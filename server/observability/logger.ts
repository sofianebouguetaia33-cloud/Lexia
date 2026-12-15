export type LogLevel = 'info' | 'warn' | 'error';

export function redactSensitiveText(input: string): string {
  return (input || '')
    .replace(/(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,}|AKIA[0-9A-Z]{16})/g, '[SECRET_REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, 'Bearer [TOKEN_REDACTED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]')
    .slice(0, 600);
}

export function logStructured(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    service: 'lexia-api',
    env: process.env.NODE_ENV || 'development',
    event,
    ...meta,
  };
  const serialized = redactSensitiveText(JSON.stringify(payload));
  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else if (process.env.LEXIA_SILENT_INFO_LOGS !== '1') {
    console.log(serialized);
  }
}

interface MetricCounters {
  startedAt: number;
  httpRequestsTotal: number;
  httpErrors4xx: number;
  httpErrors5xx: number;
  authFailures: number;
  rateLimitedTotal: number;
  storageUploadsTotal: number;
  storageDownloadsTotal: number;
  aiRequestsTotal: number;
  latenciesMs: number[];
}

const counters: MetricCounters = {
  startedAt: Date.now(),
  httpRequestsTotal: 0,
  httpErrors4xx: 0,
  httpErrors5xx: 0,
  authFailures: 0,
  rateLimitedTotal: 0,
  storageUploadsTotal: 0,
  storageDownloadsTotal: 0,
  aiRequestsTotal: 0,
  latenciesMs: [],
};

export function recordHttpMetric(statusCode: number, durationMs: number): void {
  counters.httpRequestsTotal += 1;
  if (statusCode >= 400 && statusCode < 500) counters.httpErrors4xx += 1;
  if (statusCode >= 500) counters.httpErrors5xx += 1;
  if (statusCode === 401 || statusCode === 403) counters.authFailures += 1;
  if (statusCode === 429) counters.rateLimitedTotal += 1;
  counters.latenciesMs.push(durationMs);
  if (counters.latenciesMs.length > 500) {
    counters.latenciesMs.shift();
  }
}

export function incrementStorageMetric(kind: 'upload' | 'download'): void {
  if (kind === 'upload') counters.storageUploadsTotal += 1;
  else counters.storageDownloadsTotal += 1;
}

export function incrementAiMetric(): void {
  counters.aiRequestsTotal += 1;
}

export function getOperationalMetricsSnapshot() {
  const sorted = [...counters.latenciesMs].sort((a, b) => a - b);
  const p95 = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] : 0;
  const avg =
    sorted.length > 0 ? Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length) : 0;

  return {
    uptimeSeconds: Math.round((Date.now() - counters.startedAt) / 1000),
    httpRequestsTotal: counters.httpRequestsTotal,
    httpErrors4xx: counters.httpErrors4xx,
    httpErrors5xx: counters.httpErrors5xx,
    authFailures: counters.authFailures,
    rateLimitedTotal: counters.rateLimitedTotal,
    storageUploadsTotal: counters.storageUploadsTotal,
    storageDownloadsTotal: counters.storageDownloadsTotal,
    aiRequestsTotal: counters.aiRequestsTotal,
    latencyAvgMs: avg,
    latencyP95Ms: p95,
    memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  };
}

export function formatPrometheusMetrics(): string {
  const m = getOperationalMetricsSnapshot();
  return [
    '# HELP lexia_uptime_seconds Server uptime in seconds',
    '# TYPE lexia_uptime_seconds gauge',
    `lexia_uptime_seconds ${m.uptimeSeconds}`,
    '# HELP lexia_http_requests_total Total HTTP requests processed',
    '# TYPE lexia_http_requests_total counter',
    `lexia_http_requests_total ${m.httpRequestsTotal}`,
    '# HELP lexia_http_errors_total HTTP errors by class',
    '# TYPE lexia_http_errors_total counter',
    `lexia_http_errors_total{class="4xx"} ${m.httpErrors4xx}`,
    `lexia_http_errors_total{class="5xx"} ${m.httpErrors5xx}`,
    '# HELP lexia_auth_failures_total Unauthorized/Forbidden HTTP responses',
    '# TYPE lexia_auth_failures_total counter',
    `lexia_auth_failures_total ${m.authFailures}`,
    '# HELP lexia_rate_limited_total Rate-limited requests',
    '# TYPE lexia_rate_limited_total counter',
    `lexia_rate_limited_total ${m.rateLimitedTotal}`,
    '# HELP lexia_http_latency_p95_ms P95 HTTP latency in ms',
    '# TYPE lexia_http_latency_p95_ms gauge',
    `lexia_http_latency_p95_ms ${m.latencyP95Ms}`,
    '# HELP lexia_memory_rss_mb Process resident memory in MB',
    '# TYPE lexia_memory_rss_mb gauge',
    `lexia_memory_rss_mb ${m.memoryRssMb}`,
  ].join('\n');
}
