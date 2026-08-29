import { logEvent } from './logger.js';

/**
 * Splits an array into chunks of specified size.
 */
export function chunkArray(array, chunkSize = 10) {
  const chunks = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Sends a single HTTP request to a specific URL/route and measures latency & logs response.
 */
export async function pingRoute(targetUrl, method = 'GET', headers = {}, body = null) {
  const startTime = Date.now();
  let responseData = null;
  let statusCode = 0;
  let statusText = '';
  let duration = 0;
  let success = false;
  let errorMsg = null;

  try {
    const options = {
      method,
      headers: {
        'User-Agent': 'ActiveCronServer/1.0',
        'Accept': 'application/json, text/plain, */*',
        ...headers
      }
    };

    if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      options.headers['Content-Type'] = options.headers['Content-Type'] || 'application/json';
      options.body = typeof body === 'object' ? JSON.stringify(body) : body;
    }

    const response = await fetch(targetUrl, options);
    duration = Date.now() - startTime;
    statusCode = response.status;
    statusText = response.statusText;
    success = response.ok;

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      responseData = await response.json();
    } else {
      const text = await response.text();
      // Truncate large html/js string responses for cleaner logs
      responseData = text.length > 300 ? text.substring(0, 300) + '... (truncated)' : text;
    }

    logEvent(
      success ? 'PING' : 'ERROR',
      `PING -> ${method} ${targetUrl} | Status: ${statusCode} ${statusText} | Duration: ${duration}ms`,
      { statusCode, duration, responsePreview: responseData }
    );
  } catch (err) {
    duration = Date.now() - startTime;
    errorMsg = err.message || 'Network request failed';
    logEvent('ERROR', `PING FAILED -> ${method} ${targetUrl} | Error: ${errorMsg} | Duration: ${duration}ms`, {
      error: errorMsg
    });
  }

  return {
    url: targetUrl,
    method,
    success,
    statusCode,
    statusText,
    durationMs: duration,
    timestamp: new Date().toISOString(),
    response: responseData,
    error: errorMsg
  };
}

/**
 * Pings configured target routes on a single target server URL.
 */
export async function pingTargetServer(baseUrl, routesArray) {
  const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
  const results = [];

  for (const route of routesArray) {
    const cleanRoute = route.startsWith('/') ? route : `/${route}`;
    const fullUrl = `${cleanBaseUrl}${cleanRoute}`;
    const result = await pingRoute(fullUrl);
    results.push(result);
  }

  return {
    baseUrl: cleanBaseUrl,
    executedCount: results.length,
    timestamp: new Date().toISOString(),
    results
  };
}

/**
 * Pings multiple target server URLs in batches of size (default: 10).
 */
export async function pingMultipleServers(targetUrls, routesArray, batchSize = 10) {
  const urls = Array.isArray(targetUrls) ? targetUrls : [targetUrls];
  const totalServers = urls.length;
  
  if (totalServers === 0) {
    return { totalServers: 0, totalBatches: 0, batchSize, results: [] };
  }

  const batches = chunkArray(urls, batchSize);
  const totalBatches = batches.length;
  logEvent('INFO', `Starting ping for ${totalServers} target server(s) in ${totalBatches} batch(es) of max ${batchSize}...`);

  const allServerResults = [];

  for (let bIndex = 0; bIndex < batches.length; bIndex++) {
    const currentBatch = batches[bIndex];
    logEvent('INFO', `Executing Batch ${bIndex + 1}/${totalBatches} (${currentBatch.length} server(s))...`);

    // Run all servers in current batch concurrently
    const batchPromises = currentBatch.map((serverUrl) => pingTargetServer(serverUrl, routesArray));
    const batchResults = await Promise.all(batchPromises);

    allServerResults.push(...batchResults);
  }

  logEvent('SUCCESS', `Completed pinging ${totalServers} server(s) across ${totalBatches} batch(es).`);

  return {
    totalServers,
    totalBatches,
    batchSize,
    timestamp: new Date().toISOString(),
    serverResults: allServerResults
  };
}
