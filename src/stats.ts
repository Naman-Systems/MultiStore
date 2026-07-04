export interface OpStats {
  op: string;
  count: number;
  totalMs: number;
  opsPerSec: number;
  meanMs: number;
  p50: number;
  p95: number;
  p99: number;
}

// Nearest-rank percentile. `sorted` must be ascending. p is 0..100.
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  const idx = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[idx]!;
}

// Turn a list of per-operation latencies (ms) into the numbers we report.
// opsPerSec is measured serially — one operation at a time on a single
// connection — so it reflects latency-bound throughput, not max concurrency.
export function summarize(op: string, samplesMs: number[]): OpStats {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const totalMs = samplesMs.reduce((sum, ms) => sum + ms, 0);
  const count = samplesMs.length;
  return {
    op,
    count,
    totalMs,
    opsPerSec: totalMs > 0 ? count / (totalMs / 1000) : 0,
    meanMs: count > 0 ? totalMs / count : 0,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
  };
}
