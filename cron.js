import cron from 'node-cron';
import { pingMultipleServers } from './pinger.js';
import { logEvent } from './logger.js';

let cronTask = null;
let isCronRunning = false;

export function initCron(cronSchedule, targetServerUrls, targetRoutes, batchSize = 10) {
  if (cronTask) {
    cronTask.stop();
  }

  const urls = Array.isArray(targetServerUrls) ? targetServerUrls : [targetServerUrls];
  logEvent('INFO', `Initializing Cron Job with schedule [${cronSchedule}] for ${urls.length} target server(s) (Batch Size: ${batchSize})`);

  cronTask = cron.schedule(cronSchedule, async () => {
    logEvent('INFO', `Cron Triggered: Executing routine batch pings...`);
    try {
      const summary = await pingMultipleServers(urls, targetRoutes, batchSize);
      logEvent('SUCCESS', `Cron Routine Completed. Pinged ${summary.totalServers} server(s) in ${summary.totalBatches} batch(es).`);
    } catch (err) {
      logEvent('ERROR', `Cron Execution Error: ${err.message}`);
    }
  });

  isCronRunning = true;
  return cronTask;
}

export function stopCron() {
  if (cronTask) {
    cronTask.stop();
    isCronRunning = false;
    logEvent('INFO', 'Cron job stopped.');
    return { success: true, message: 'Cron job stopped.' };
  }
  return { success: false, message: 'No cron job is running.' };
}

export function startCron() {
  if (cronTask) {
    cronTask.start();
    isCronRunning = true;
    logEvent('INFO', 'Cron job started.');
    return { success: true, message: 'Cron job started.' };
  }
  return { success: false, message: 'Cron task not initialized.' };
}

export function getCronStatus() {
  return {
    isRunning: isCronRunning,
    taskExists: !!cronTask
  };
}
