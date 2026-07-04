import { describe, it, expect } from "vitest";
import { renderTable, toCsv, toJson } from "../src/report";
import type { StoreResult } from "../src/benchmark";

const results: StoreResult[] = [
  {
    store: "redis",
    ops: [
      { op: "write", count: 10, totalMs: 5, opsPerSec: 2000, meanMs: 0.5, p50: 0.4, p95: 0.9, p99: 1.1 },
      { op: "pointRead", count: 10, totalMs: 4, opsPerSec: 2500, meanMs: 0.4, p50: 0.3, p95: 0.7, p99: 0.9 },
    ],
  },
];

describe("report", () => {
  it("renders one table row per store/op with a header and divider", () => {
    const table = renderTable(results);
    const lines = table.split("\n");
    // header + divider + 2 data rows
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("store");
    expect(lines[0]).toContain("ops/sec");
    expect(table).toContain("redis");
    expect(table).toContain("pointRead");
  });

  it("keeps table columns aligned", () => {
    const lines = renderTable(results).split("\n");
    const width = lines[0]!.length;
    for (const line of lines) expect(line.length).toBe(width);
  });

  it("exports csv with a header and a row per op", () => {
    const csv = toCsv(results).split("\n");
    expect(csv[0]).toBe("store,op,count,p50 (ms),p95 (ms),p99 (ms),mean (ms),ops/sec");
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain("redis,write,10");
  });

  it("exports json that round-trips back to the results", () => {
    expect(JSON.parse(toJson(results))).toEqual(results);
  });
});
