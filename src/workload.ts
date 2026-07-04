import type { Item } from "./types";

export interface WorkloadConfig {
  writes: number;
  pointReads: number;
  rangeReads: number;
  rangeSize: number;
  seed: number;
}

export const DEFAULT_WORKLOAD: WorkloadConfig = {
  writes: 10_000,
  pointReads: 1_000,
  rangeReads: 100,
  rangeSize: 100,
  seed: 1,
};

export interface Workload {
  // The records to insert, in order.
  records: Item[];
  // Ids to point-read, sampled from the written set.
  pointReadIds: string[];
  rangeReads: number;
  rangeSize: number;
}

const CATEGORIES = ["alpha", "beta", "gamma", "delta", "epsilon"];

// mulberry32 — tiny deterministic PRNG. Seeded so every store sees byte-for-byte
// the same records and the same read ids; that's what makes the comparison fair.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorkload(cfg: WorkloadConfig): Workload {
  const rand = mulberry32(cfg.seed);

  // Fixed epoch base and a 1s step per record, so timestamps are strictly
  // increasing and "last N by ts" is unambiguous across all three stores.
  const baseTs = Date.UTC(2024, 0, 1);

  const records: Item[] = new Array(cfg.writes);
  for (let i = 0; i < cfg.writes; i++) {
    records[i] = {
      id: `rec-${i}`,
      name: `item ${i}`,
      category: CATEGORIES[Math.floor(rand() * CATEGORIES.length)]!,
      value: Math.floor(rand() * 1000),
      ts: baseTs + i * 1000,
    };
  }

  const pointReadIds: string[] = new Array(cfg.pointReads);
  for (let i = 0; i < cfg.pointReads; i++) {
    pointReadIds[i] = `rec-${Math.floor(rand() * cfg.writes)}`;
  }

  return {
    records,
    pointReadIds,
    rangeReads: cfg.rangeReads,
    rangeSize: cfg.rangeSize,
  };
}
