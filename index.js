import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { pingMultipleServers, pingRoute } from './pinger.js';
import { logEvent, getLogs, clearLogs } from './logger.js';
import { initCron, startCron, stopCron, getCronStatus } from './cron.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

// Parse target server URLs (supports comma-separated TARGET_SERVER_URLS or single TARGET_SERVER_URL)
const rawUrls = process.env.TARGET_SERVER_URLS || process.env.TARGET_SERVER_URL || 'http://127.0.0.1:8000';
const TARGET_SERVER_URLS = rawUrls.split(',').map((u) => u.trim()).filter(Boolean);

const TARGET_ROUTES = (process.env.TARGET_ROUTES || '/health').split(',').map((r) => r.trim());
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE, 10) || 10;
const CRON_SCHEDULE = process.env.CRON_SCHEDULE || '*/14 * * * *';
const CRON_ENABLED = process.env.CRON_ENABLED === 'true';

app.use(cors());
app.use(express.json());

// Root Dashboard & Status Route
app.get('/', (req, res) => {
  res.json({
    service: 'Active Node.js Server & Cron Job Service',
    status: 'online',
    timestamp: new Date().toISOString(),
    config: {
      targetServerUrls: TARGET_SERVER_URLS,
      totalServersConfigured: TARGET_SERVER_URLS.length,
      targetRoutes: TARGET_ROUTES,
      batchSize: BATCH_SIZE,
      cronSchedule: CRON_SCHEDULE,
      cronStatus: getCronStatus()
    },
    endpoints: {
      'GET /ping': 'Pings all configured target server URLs in batches of 10 and logs responses',
      'POST /ping-batch': 'Pings custom array of server URLs in batches of 10 ({ urls: [], routes: [], batchSize: 10 })',
      'POST /ping-route': 'Pings single target URL/route with custom method/headers/body',
      'GET /logs': 'Returns 5-minute rolling log history',
      'DELETE /logs': 'Clears log history',
      'POST /cron/start': 'Starts scheduled cron job',
      'POST /cron/stop': 'Stops scheduled cron job'
    }
  });
});

// Route: Trigger manual batch ping to configured target server URLs
app.get('/ping', async (req, res) => {
  logEvent('INFO', `Manual GET /ping request received from ${req.ip}`);
  try {
    const summary = await pingMultipleServers(TARGET_SERVER_URLS, TARGET_ROUTES, BATCH_SIZE);
    res.json({
      success: true,
      message: `Pinged ${summary.totalServers} server(s) across ${summary.totalBatches} batch(es) (Batch Size: ${summary.batchSize})`,
      data: summary
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to execute batch pings',
      error: error.message
    });
  }
});

// Route: Trigger batch ping to a custom array of URLs
app.post('/ping-batch', async (req, res) => {
  const { urls, routes, batchSize = 10 } = req.body;
  const targetUrls = Array.isArray(urls) ? urls : TARGET_SERVER_URLS;
  const targetRoutes = Array.isArray(routes) ? routes : TARGET_ROUTES;
  const size = parseInt(batchSize, 10) || 10;

  logEvent('INFO', `Custom POST /ping-batch request received for ${targetUrls.length} URL(s)`);
  try {
    const summary = await pingMultipleServers(targetUrls, targetRoutes, size);
    res.json({
      success: true,
      data: summary
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Route: Trigger ping to a single custom route or custom URL
app.post('/ping-route', async (req, res) => {
  const { url, route, method = 'GET', headers = {}, body = null } = req.body;
  
  let targetUrl = url;
  if (!targetUrl && route) {
    const cleanBase = TARGET_SERVER_URLS[0].replace(/\/+$/, '');
    const cleanRoute = route.startsWith('/') ? route : `/${route}`;
    targetUrl = `${cleanBase}${cleanRoute}`;
  }

  if (!targetUrl) {
    return res.status(400).json({
      success: false,
      error: 'Please provide either "url" (full URL) or "route" (relative path to target server) in request body.'
    });
  }

  logEvent('INFO', `Custom POST /ping-route request received for ${method} ${targetUrl}`);
  try {
    const result = await pingRoute(targetUrl, method, headers, body);
    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Route: View execution logs history
app.get('/logs', (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  res.json({
    success: true,
    count: getLogs(limit).length,
    logs: getLogs(limit)
  });
});

// Route: Clear log history
app.delete('/logs', (req, res) => {
  const result = clearLogs();
  res.json(result);
});

// Route: Start cron job
app.post('/cron/start', (req, res) => {
  const result = startCron();
  res.json(result);
});

// Route: Stop cron job
app.post('/cron/stop', (req, res) => {
  const result = stopCron();
  res.json(result);
});

// Initialize Cron Job if enabled
if (CRON_ENABLED) {
  initCron(CRON_SCHEDULE, TARGET_SERVER_URLS, TARGET_ROUTES, BATCH_SIZE);
}

// Start Express HTTP server
app.listen(PORT, () => {
  logEvent('INFO', `Server active & listening on http://localhost:${PORT}`);
  logEvent('INFO', `Configured Target Servers (${TARGET_SERVER_URLS.length}): ${TARGET_SERVER_URLS.join(', ')}`);
  logEvent('INFO', `Target routes to ping: ${TARGET_ROUTES.join(', ')}`);
  logEvent('INFO', `Batching mode active: Max ${BATCH_SIZE} servers per batch`);
});
