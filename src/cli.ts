import { writeFileSync } from "node:fs";
import { Command } from "commander";

import type { StoreAdapter, StoreName } from "./types";
import { buildWorkload, DEFAULT_WORKLOAD } from "./workload";
import { runBenchmark, type StoreResult } from "./benchmark";
import { renderTable, toCsv, toJson } from "./report";
import { RedisAdapter } from "./adapters/redis";
import { MongoAdapter } from "./adapters/mongo";
import { CassandraAdapter } from "./adapters/cassandra";

const ALL_STORES: StoreName[] = ["redis", "mongo", "cassandra"];

function makeAdapter(name: StoreName): StoreAdapter {
  switch (name) {
    case "redis":
      return new RedisAdapter();
    case "mongo":
      return new MongoAdapter();
    case "cassandra":
      return new CassandraAdapter();
  }
}

function parseStores(value: string): StoreName[] {
  if (value === "all") return ALL_STORES;
  const names = value.split(",").map((s) => s.trim().toLowerCase());
  const invalid = names.filter((n) => !ALL_STORES.includes(n as StoreName));
  if (invalid.length > 0) {
    throw new Error(`unknown store(s): ${invalid.join(", ")}. pick from ${ALL_STORES.join(", ")} or all`);
  }
  return names as StoreName[];
}

function toInt(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`expected a non-negative integer, got "${value}"`);
  return n;
}

interface Options {
  store: StoreName[];
  writes: number;
  pointReads: number;
  rangeReads: number;
  rangeSize: number;
  seed: number;
  format: "table" | "csv" | "json";
  out?: string;
}

async function main(opts: Options): Promise<void> {
  const workload = buildWorkload({
    writes: opts.writes,
    pointReads: opts.pointReads,
    rangeReads: opts.rangeReads,
    rangeSize: opts.rangeSize,
    seed: opts.seed,
  });

  const results: StoreResult[] = [];
  for (const name of opts.store) {
    const adapter = makeAdapter(name);
    try {
      await adapter.connect();
      // progress goes to stderr so stdout stays clean for csv/json piping.
      process.stderr.write(
        `running ${opts.writes} writes / ${opts.pointReads} point reads / ${opts.rangeReads} range reads against ${name}...\n`,
      );
      results.push(await runBenchmark(adapter, workload));
    } catch (err) {
      process.stderr.write(`skipping ${name}: ${(err as Error).message}\n`);
    } finally {
      await adapter.disconnect().catch(() => undefined);
    }
  }

  if (results.length === 0) {
    process.stderr.write("no stores were reachable — is docker-compose up?\n");
    process.exitCode = 1;
    return;
  }

  const output =
    opts.format === "csv" ? toCsv(results) : opts.format === "json" ? toJson(results) : renderTable(results);

  if (opts.out) {
    writeFileSync(opts.out, output + "\n");
    process.stderr.write(`wrote ${opts.format} to ${opts.out}\n`);
  } else {
    process.stdout.write(output + "\n");
  }
}

const program = new Command();
program
  .name("multistore")
  .description("Run one workload against MongoDB, Cassandra and Redis and compare the numbers.")
  .option("--store <list>", "comma list of stores, or 'all'", parseStores, ALL_STORES)
  .option("--writes <n>", "records to insert", toInt, DEFAULT_WORKLOAD.writes)
  .option("--point-reads <n>", "point reads by id", toInt, DEFAULT_WORKLOAD.pointReads)
  .option("--range-reads <n>", "range reads (last N by ts)", toInt, DEFAULT_WORKLOAD.rangeReads)
  .option("--range-size <n>", "rows returned per range read", toInt, DEFAULT_WORKLOAD.rangeSize)
  .option("--seed <n>", "prng seed for the workload", toInt, DEFAULT_WORKLOAD.seed)
  .option("--format <fmt>", "table | csv | json", "table")
  .option("--out <file>", "write output to a file instead of stdout");

program.parse();
const parsed = program.opts();

main({
  store: parsed.store,
  writes: parsed.writes,
  pointReads: parsed.pointReads,
  rangeReads: parsed.rangeReads,
  rangeSize: parsed.rangeSize,
  seed: parsed.seed,
  format: parsed.format,
  out: parsed.out,
}).catch((err) => {
  process.stderr.write(`${(err as Error).message}\n`);
  process.exitCode = 1;
});
