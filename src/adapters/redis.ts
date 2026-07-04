import Redis from "ioredis";
import { config } from "../config";
import type { Item, StoreAdapter } from "../types";

// Each record lives in its own hash at `record:<id>` for point reads, and its
// id is also held in a sorted set scored by timestamp so "last N by ts" is a
// single ZREVRANGE. Redis has no query engine, so the index we need has to be
// maintained by hand on every write.
const INDEX_KEY = "records:by_ts";
const recordKey = (id: string) => `record:${id}`;

function toItem(hash: Record<string, string>): Item {
  return {
    id: hash.id!,
    name: hash.name!,
    category: hash.category!,
    value: Number(hash.value),
    ts: Number(hash.ts),
  };
}

export class RedisAdapter implements StoreAdapter {
  readonly name = "redis";
  private client: Redis;

  constructor() {
    this.client = new Redis(config.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
    });
  }

  async connect(): Promise<void> {
    await this.client.connect();
  }

  async disconnect(): Promise<void> {
    this.client.disconnect();
  }

  async reset(): Promise<void> {
    const keys = await this.client.keys("record:*");
    if (keys.length > 0) await this.client.del(...keys);
    await this.client.del(INDEX_KEY);
  }

  async write(record: Item): Promise<void> {
    await this.client.hset(recordKey(record.id), {
      id: record.id,
      name: record.name,
      category: record.category,
      value: String(record.value),
      ts: String(record.ts),
    });
    await this.client.zadd(INDEX_KEY, record.ts, record.id);
  }

  async pointRead(id: string): Promise<Item | null> {
    const hash = await this.client.hgetall(recordKey(id));
    if (Object.keys(hash).length === 0) return null;
    return toItem(hash as Record<string, string>);
  }

  async rangeRead(limit: number): Promise<Item[]> {
    const ids = await this.client.zrevrange(INDEX_KEY, 0, limit - 1);
    if (ids.length === 0) return [];

    // Fetch the full records for those ids in one round trip.
    const pipeline = this.client.pipeline();
    for (const id of ids) pipeline.hgetall(recordKey(id));
    const replies = await pipeline.exec();

    if (!replies) return [];
    return replies.map(([, hash]) => toItem(hash as Record<string, string>));
  }
}
