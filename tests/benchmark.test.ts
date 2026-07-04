import { describe, it, expect } from "vitest";
import { runBenchmark } from "../src/benchmark";
import { buildWorkload, DEFAULT_WORKLOAD } from "../src/workload";
import type { Item, StoreAdapter } from "../src/types";

// A trivial in-memory store so we can exercise the runner without any database.
class MemoryAdapter implements StoreAdapter {
  readonly name = "memory";
  private byId = new Map<string, Item>();
  private byTime: Item[] = [];

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> {}
  async reset(): Promise<void> {
    this.byId.clear();
    this.byTime = [];
  }
  async write(record: Item): Promise<void> {
    this.byId.set(record.id, record);
    this.byTime.push(record);
  }
  async pointRead(id: string): Promise<Item | null> {
    return this.byId.get(id) ?? null;
  }
  async rangeRead(limit: number): Promise<Item[]> {
    return [...this.byTime].sort((a, b) => b.ts - a.ts).slice(0, limit);
  }
}

describe("runBenchmark", () => {
  it("reports stats for every operation type", async () => {
    const workload = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 50, pointReads: 20, rangeReads: 5 });
    const result = await runBenchmark(new MemoryAdapter(), workload);

    expect(result.store).toBe("memory");
    expect(result.ops.map((o) => o.op)).toEqual(["write", "pointRead", "rangeRead"]);
    expect(result.ops[0]!.count).toBe(50);
    expect(result.ops[1]!.count).toBe(20);
    expect(result.ops[2]!.count).toBe(5);
  });

  it("starts from a clean store on every run", async () => {
    const adapter = new MemoryAdapter();
    const workload = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 30, pointReads: 10, rangeReads: 3 });
    await runBenchmark(adapter, workload);
    await runBenchmark(adapter, workload);
    // range read should still only see the 30 records from the latest reset.
    const rows = await adapter.rangeRead(1000);
    expect(rows).toHaveLength(30);
  });
});
