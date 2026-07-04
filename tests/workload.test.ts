import { describe, it, expect } from "vitest";
import { buildWorkload, DEFAULT_WORKLOAD } from "../src/workload";

describe("buildWorkload", () => {
  it("produces the requested number of records and read ids", () => {
    const wl = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 500, pointReads: 50 });
    expect(wl.records).toHaveLength(500);
    expect(wl.pointReadIds).toHaveLength(50);
  });

  it("is deterministic for a given seed", () => {
    const a = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 100, pointReads: 20, seed: 7 });
    const b = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 100, pointReads: 20, seed: 7 });
    expect(b.records).toEqual(a.records);
    expect(b.pointReadIds).toEqual(a.pointReadIds);
  });

  it("changes the data when the seed changes", () => {
    const a = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 100, pointReads: 20, seed: 1 });
    const b = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 100, pointReads: 20, seed: 2 });
    // ids/timestamps are positional so they match; the random fields should not.
    expect(b.records.map((r) => r.value)).not.toEqual(a.records.map((r) => r.value));
  });

  it("gives every record a strictly increasing timestamp", () => {
    const wl = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 200 });
    for (let i = 1; i < wl.records.length; i++) {
      expect(wl.records[i]!.ts).toBeGreaterThan(wl.records[i - 1]!.ts);
    }
  });

  it("only samples read ids that were actually written", () => {
    const wl = buildWorkload({ ...DEFAULT_WORKLOAD, writes: 100, pointReads: 100 });
    const written = new Set(wl.records.map((r) => r.id));
    for (const id of wl.pointReadIds) {
      expect(written.has(id)).toBe(true);
    }
  });
});
