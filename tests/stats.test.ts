import { describe, it, expect } from "vitest";
import { percentile, summarize } from "../src/stats";

describe("percentile", () => {
  const sorted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it("returns 0 for an empty sample", () => {
    expect(percentile([], 95)).toBe(0);
  });

  it("returns the max at p100", () => {
    expect(percentile(sorted, 100)).toBe(10);
  });

  it("picks the nearest rank below the max", () => {
    expect(percentile(sorted, 50)).toBe(5);
    expect(percentile(sorted, 95)).toBe(10);
    expect(percentile(sorted, 90)).toBe(9);
  });

  it("handles a single sample", () => {
    expect(percentile([42], 99)).toBe(42);
  });
});

describe("summarize", () => {
  it("computes count, mean and throughput from latencies", () => {
    // four ops, 10ms each -> 40ms total -> 100 ops/sec
    const stats = summarize("write", [10, 10, 10, 10]);
    expect(stats.count).toBe(4);
    expect(stats.totalMs).toBe(40);
    expect(stats.meanMs).toBe(10);
    expect(stats.opsPerSec).toBe(100);
  });

  it("does not divide by zero on an empty sample", () => {
    const stats = summarize("write", []);
    expect(stats.opsPerSec).toBe(0);
    expect(stats.meanMs).toBe(0);
  });
});
