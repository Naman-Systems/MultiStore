import type { StoreResult } from "./benchmark";

const COLUMNS = ["store", "op", "count", "p50 (ms)", "p95 (ms)", "p99 (ms)", "mean (ms)", "ops/sec"] as const;

function fmt(n: number): string {
  return n.toFixed(3);
}

function toRows(results: StoreResult[]): string[][] {
  const rows: string[][] = [];
  for (const result of results) {
    for (const op of result.ops) {
      rows.push([
        result.store,
        op.op,
        String(op.count),
        fmt(op.p50),
        fmt(op.p95),
        fmt(op.p99),
        fmt(op.meanMs),
        String(Math.round(op.opsPerSec)),
      ]);
    }
  }
  return rows;
}

// A plain monospace table — no dependency, prints the same everywhere.
export function renderTable(results: StoreResult[]): string {
  const rows = toRows(results);
  const header = [...COLUMNS];
  const widths = header.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i]!.length)),
  );

  const line = (cells: string[]) =>
    "| " + cells.map((c, i) => c.padEnd(widths[i]!)).join(" | ") + " |";
  const divider = "|" + widths.map((w) => "-".repeat(w + 2)).join("|") + "|";

  return [line(header), divider, ...rows.map(line)].join("\n");
}

export function toCsv(results: StoreResult[]): string {
  const rows = toRows(results);
  return [COLUMNS.join(","), ...rows.map((r) => r.join(","))].join("\n");
}

export function toJson(results: StoreResult[]): string {
  return JSON.stringify(results, null, 2);
}
