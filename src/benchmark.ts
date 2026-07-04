import type { StoreAdapter } from "./types";
import type { Workload } from "./workload";
import { summarize, type OpStats } from "./stats";

export interface StoreResult {
  store: string;
  ops: OpStats[];
}

// Run `fn` n times, timing each call on its own so we get a full latency
// distribution rather than just an average.
async function timeEach(n: number, fn: (i: number) => Promise<unknown>): Promise<number[]> {
  const samples = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    await fn(i);
    samples[i] = performance.now() - start;
  }
  return samples;
}

export async function runBenchmark(adapter: StoreAdapter, workload: Workload): Promise<StoreResult> {
  await adapter.reset();

  const { records, pointReadIds, rangeReads, rangeSize } = workload;

  const writeSamples = await timeEach(records.length, (i) => adapter.write(records[i]!));
  const pointSamples = await timeEach(pointReadIds.length, (i) => adapter.pointRead(pointReadIds[i]!));
  const rangeSamples = await timeEach(rangeReads, () => adapter.rangeRead(rangeSize));

  return {
    store: adapter.name,
    ops: [
      summarize("write", writeSamples),
      summarize("pointRead", pointSamples),
      summarize("rangeRead", rangeSamples),
    ],
  };
}
