// One flat record shape shared by every store, so the workload is identical
// no matter which adapter runs it.
export interface Item {
  id: string;
  name: string;
  category: string;
  value: number;
  ts: number;
}

// Every store implements exactly this and nothing more. If an adapter needs a
// different schema to do the "same" logical operation (Cassandra does), that
// difference lives inside the adapter and is written up in the README — the
// interface it exposes stays the same.
export interface StoreAdapter {
  readonly name: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  // Drop any existing data and (re)create schema, so every run starts clean.
  reset(): Promise<void>;
  write(record: Item): Promise<void>;
  pointRead(id: string): Promise<Item | null>;
  rangeRead(limit: number): Promise<Item[]>;
}

export type StoreName = "redis" | "mongo" | "cassandra";
