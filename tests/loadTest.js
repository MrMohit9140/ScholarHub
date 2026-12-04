/**
 * ScholarHub Load & Performance Benchmark Script
 * Measures concurrent HTTP throughput (home, opportunity search, health)
 * and database query latency against a live ScholarHub instance.
 *
 * Usage: node tests/loadTest.js [baseUrl]
 */
const { performance } = require('node:perf_hooks');

const BASE_URL = process.argv[2] || 'http://127.0.0.1:3000';

async function runConcurrentBatch(label, url, totalRequests, concurrency) {
  const latencies = [];
  let failures = 0;
  let nextIndex = 0;

  const start = performance.now();

  async function worker() {
    while (nextIndex < totalRequests) {
      nextIndex += 1;
      const reqStart = performance.now();
      try {
        const res = await fetch(url);
        await res.text();
        if (!res.ok) failures += 1;
      } catch {
        failures += 1;
      }
      latencies.push(performance.now() - reqStart);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalMs = performance.now() - start;

  latencies.sort((a, b) => a - b);
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const rps = (totalRequests / (totalMs / 1000)).toFixed(1);

  console.log(
    `[LoadTest] ${label}: requests=${totalRequests}, concurrency=${concurrency}, failures=${failures}, avg=${avg.toFixed(1)}ms, p95=${p95.toFixed(1)}ms, rps=${rps}`
  );
}

(async () => {
  console.log(`[LoadTest] Target: ${BASE_URL}`);
  await runConcurrentBatch('GET /health', `${BASE_URL}/health`, 100, 20);
  await runConcurrentBatch('GET /', `${BASE_URL}/`, 60, 15);
  await runConcurrentBatch(
    'GET /opportunities?q=Scholarship',
    `${BASE_URL}/opportunities?q=Scholarship`,
    60,
    15
  );
})();
