// In-memory log store with 5-minute auto-clearing TTL
const logHistory = [];
const LOG_TTL_MS = 5 * 60 * 1000; // 5 minutes in milliseconds
const MAX_LOGS = 200;

/**
 * Removes log entries older than 5 minutes.
 */
export function pruneExpiredLogs() {
  const now = Date.now();
  for (let i = logHistory.length - 1; i >= 0; i--) {
    const entryTime = new Date(logHistory[i].timestamp).getTime();
    if (now - entryTime > LOG_TTL_MS) {
      logHistory.splice(i, 1);
    }
  }
}

// Automatically run cleanup routine every 60 seconds
setInterval(pruneExpiredLogs, 60 * 1000);

export function logEvent(type, message, details = null) {
  pruneExpiredLogs();

  const timestamp = new Date().toISOString();
  const entry = {
    id: Date.now() + Math.random().toString(36).substring(2, 6),
    timestamp,
    type, // 'INFO' | 'SUCCESS' | 'ERROR' | 'PING'
    message,
    details
  };

  logHistory.unshift(entry);
  if (logHistory.length > MAX_LOGS) {
    logHistory.pop();
  }

  const prefix = `[${timestamp}] [${type}]`;
  if (type === 'ERROR') {
    console.error(`${prefix} ${message}`, details ? details : '');
  } else if (type === 'SUCCESS' || type === 'PING') {
    console.log(`\x1b[32m${prefix}\x1b[0m ${message}`, details ? details : '');
  } else {
    console.log(`\x1b[36m${prefix}\x1b[0m ${message}`, details ? details : '');
  }

  return entry;
}

export function getLogs(limit = 50) {
  pruneExpiredLogs();
  return logHistory.slice(0, limit);
}

export function clearLogs() {
  logHistory.length = 0;
  return { success: true, message: 'Logs cleared manually.' };
}
