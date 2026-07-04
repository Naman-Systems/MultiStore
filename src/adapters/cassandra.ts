import { Client, types } from "cassandra-driver";
import { config } from "../config";
import type { Item, StoreAdapter } from "../types";
import * as cql from "./cql";

// ts is a bigint column. The driver represents bigint as its own Long type, so
// we convert on the way in and back to a JS number on the way out.
function toItem(row: types.Row): Item {
  const ts = row.get("ts");
  return {
    id: row.get("id"),
    name: row.get("name"),
    category: row.get("category"),
    value: row.get("value"),
    ts: typeof ts === "number" ? ts : ts.toNumber(),
  };
}

export class CassandraAdapter implements StoreAdapter {
  readonly name = "cassandra";
  private client: Client;

  constructor() {
    this.client = new Client({
      contactPoints: config.cassandra.contactPoints,
      localDataCenter: config.cassandra.localDataCenter,
    });
  }

  async connect(): Promise<void> {
    await this.client.connect();
  }

  async disconnect(): Promise<void> {
    await this.client.shutdown();
  }

  async reset(): Promise<void> {
    await this.client.execute(cql.createKeyspaceCql());
    await this.client.execute(cql.dropByIdCql);
    await this.client.execute(cql.dropByTimeCql);
    await this.client.execute(cql.createByIdCql);
    await this.client.execute(cql.createByTimeCql);
  }

  async write(record: Item): Promise<void> {
    const ts = types.Long.fromNumber(record.ts);
    // One logical write fans out to both tables — this is the denormalization cost.
    await this.client.execute(
      cql.insertByIdCql,
      [record.id, record.name, record.category, record.value, ts],
      { prepare: true },
    );
    await this.client.execute(
      cql.insertByTimeCql,
      [cql.TIME_BUCKET, ts, record.id, record.name, record.category, record.value],
      { prepare: true },
    );
  }

  async pointRead(id: string): Promise<Item | null> {
    const result = await this.client.execute(cql.pointReadCql, [id], { prepare: true });
    const row = result.first();
    return row ? toItem(row) : null;
  }

  async rangeRead(limit: number): Promise<Item[]> {
    const result = await this.client.execute(cql.rangeReadCql(limit), [cql.TIME_BUCKET], {
      prepare: true,
    });
    return result.rows.map(toItem);
  }
}
