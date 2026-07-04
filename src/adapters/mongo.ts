import { MongoClient, type Collection } from "mongodb";
import { config } from "../config";
import type { Item, StoreAdapter } from "../types";

// We store the record id as Mongo's own _id (which is unique and indexed for
// free), so point reads hit the primary key. Range reads need an explicit index
// on ts; without it Mongo would collection-scan and sort in memory.
interface MongoDoc {
  _id: string;
  name: string;
  category: string;
  value: number;
  ts: number;
}

const DB_NAME = "multistore";
const COLLECTION = "records";

function toItem(doc: MongoDoc): Item {
  return {
    id: doc._id,
    name: doc.name,
    category: doc.category,
    value: doc.value,
    ts: doc.ts,
  };
}

export class MongoAdapter implements StoreAdapter {
  readonly name = "mongo";
  private client: MongoClient;
  private collection!: Collection<MongoDoc>;

  constructor() {
    this.client = new MongoClient(config.mongoUrl);
  }

  async connect(): Promise<void> {
    await this.client.connect();
    this.collection = this.client.db(DB_NAME).collection<MongoDoc>(COLLECTION);
  }

  async disconnect(): Promise<void> {
    await this.client.close();
  }

  async reset(): Promise<void> {
    // drop() throws if the collection doesn't exist yet; that's fine on a fresh db.
    await this.collection.drop().catch(() => undefined);
    await this.collection.createIndex({ ts: -1 });
  }

  async write(record: Item): Promise<void> {
    await this.collection.insertOne({
      _id: record.id,
      name: record.name,
      category: record.category,
      value: record.value,
      ts: record.ts,
    });
  }

  async pointRead(id: string): Promise<Item | null> {
    const doc = await this.collection.findOne({ _id: id });
    return doc ? toItem(doc) : null;
  }

  async rangeRead(limit: number): Promise<Item[]> {
    const docs = await this.collection.find().sort({ ts: -1 }).limit(limit).toArray();
    return docs.map(toItem);
  }
}
