# MultiStore

Runs the same small workload against **MongoDB** (document), **Cassandra**
(wide-column) and **Redis** (key-value), and prints latency and throughput
side by side. The point isn't to crown a winner — it's to see *why* each store
is fast or slow at a given operation given how it stores and indexes data.

Three operations, three stores, one table. That's the whole thing.

## What it measures

The same workload runs against every store:

- **write** — insert N flat records (`id`, `name`, `category`, `value`, `ts`),
  one at a time.
- **pointRead** — fetch a record by its id, M times.
- **rangeRead** — read the last K records by timestamp (`ORDER BY ts DESC LIMIT K`).

Every operation is timed individually so we get a real latency distribution
(p50/p95/p99), not just an average. The records and the read ids come from a
seeded generator, so all three stores see byte-for-byte the same data and the
same reads — the comparison is fair.

## Quick start

You need Docker and Node 20+.

```bash
docker compose up -d      # start redis, mongo, cassandra (give cassandra ~40s)
npm install
npm run bench             # runs the default workload against all three
```

That's it. `docker compose down` when you're done. See [SETUP.md](SETUP.md) for
detailed steps, configuration, and troubleshooting.

Options:

```bash
# only some stores
npm run bench -- --store redis,mongo

# smaller/larger workload
npm run bench -- --writes 5000 --point-reads 500 --range-reads 50

# export instead of printing a table
npm run bench -- --format json --out results/run.json
npm run bench -- --format csv  --out results/run.csv
```

Defaults are 10,000 writes, 1,000 point reads, 100 range reads (100 rows each).
Connection settings default to the compose stack; override with `REDIS_URL`,
`MONGO_URL`, `CASSANDRA_CONTACT_POINTS` / `CASSANDRA_DC` if needed.

## How each store models the data

The workload is the same, but "read by id" and "read the last N by time" want
different things from the storage engine. Here's what each adapter does and why.

### Redis — `src/adapters/redis.ts`

- Each record is a hash at `record:<id>` → point read is one `HGETALL`.
- There's no query engine, so we maintain the "by time" index ourselves: a
  sorted set `records:by_ts` scored by timestamp. A range read is
  `ZREVRANGE 0 K-1` to get the ids, then a pipelined `HGETALL` per id.
- **Trade-off:** the index only exists because we built it on every write. Redis
  gives you nothing for free, but the primitives are in-memory and fast.

### MongoDB — `src/adapters/mongo.ts`

- Record id is stored as `_id`, which is unique and indexed for free → point
  read hits the primary key.
- Range read is `find().sort({ ts: -1 }).limit(K)`, backed by an explicit
  index on `ts` (created in `reset()`). Without that index Mongo would scan the
  collection and sort in memory.
- **Trade-off:** flexible and "just works" with normal-looking queries, at the
  cost of a general-purpose engine that's rarely the fastest at any one thing.

### Cassandra — `src/adapters/cassandra.ts`, `src/adapters/cql.ts`

This is where the data-model tradeoff is most visible. Cassandra filters and
sorts efficiently *only* on the primary key, and a table has exactly one. Our
two reads want different keys:

- point read by id → `id` needs to be the **partition key**
- last N by ts → `ts` needs to be a **clustering column ordered DESC**

You can't get both from one table, so we keep **two**:

```sql
records_by_id   (id text PRIMARY KEY, ...)                 -- point reads
records_by_time (bucket int, ts bigint, ..., PRIMARY KEY ((bucket), ts))
                WITH CLUSTERING ORDER BY (ts DESC)          -- range reads
```

Every write inserts into **both** tables. That's the classic Cassandra move:
**model per query, denormalize, and pay for it on writes.** Reads are then a
single-partition lookup with no scatter-gather.

One caveat kept simple for the benchmark: `records_by_time` uses a single
`bucket = 0`, so all rows land in one partition. That's fine for 10k rows; in
production you'd bucket by day/hour so a partition never grows unbounded.

## Results

Numbers from one local run on a single-node stack (10k writes, 1k point reads,
100 range reads). **They will differ on your machine** — treat the *shape* as
the takeaway, not the absolute values.

| store     | op        | count | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | ops/sec |
|-----------|-----------|-------|----------|----------|----------|-----------|---------|
| redis     | write     | 10000 | 0.234    | 1.199    | 1.847    | 0.390     | 2566    |
| redis     | pointRead | 1000  | 0.110    | 0.469    | 0.651    | 0.170     | 5867    |
| redis     | rangeRead | 100   | 3.807    | 7.798    | 12.034   | 4.172     | 240     |
| mongo     | write     | 10000 | 1.424    | 3.055    | 4.645    | 1.606     | 623     |
| mongo     | pointRead | 1000  | 2.516    | 4.996    | 7.465    | 2.748     | 364     |
| mongo     | rangeRead | 100   | 3.953    | 6.247    | 6.806    | 4.216     | 237     |
| cassandra | write     | 10000 | 2.491    | 7.087    | 9.976    | 3.089     | 324     |
| cassandra | pointRead | 1000  | 2.822    | 4.552    | 6.022    | 2.994     | 334     |
| cassandra | rangeRead | 100   | 6.275    | 10.519   | 11.513   | 6.938     | 144     |

### Reading the table

- **Redis wins point reads and writes by a wide margin.** Both are a single
  in-memory hash operation — no disk, no query planning, no index maintenance
  beyond the one sorted-set update on write. This is exactly what a key-value
  store is for.
- **Redis range read is comparatively slow** — not because the sorted set is
  slow, but because rebuilding the full records means `ZREVRANGE` plus one
  `HGETALL` per row (100 fetches). The lookup is cheap; reassembling documents
  from a KV store is the cost. If we only needed the ids, it'd be one command.
- **Cassandra's writes are the slowest here**, and that's by design: each
  logical write is *two* inserts (one per table) to keep both reads on their own
  key. You trade write throughput for reads that never scatter across nodes.
- **Cassandra point/range reads are single-partition lookups**, so they're
  steady, but on a cold single node with a JVM warming up they don't beat
  Redis. Cassandra's real strength — horizontal write scaling and predictable
  reads across a large cluster — doesn't show up in a laptop benchmark.
- **Mongo sits in the middle almost everywhere.** A general-purpose engine with
  proper indexes is rarely the fastest at any single operation but is flexible
  and predictable — you write ordinary queries and they work.

The headline: the "best" store depends entirely on the operation and the access
pattern. Point-read-heavy and latency-sensitive → Redis. Query flexibility →
Mongo. Write-heavy at scale with reads designed up front → Cassandra.

## A couple of things to keep in mind

- Throughput here is **serial** — one operation at a time on a single
  connection — so `ops/sec` reflects latency-bound throughput, not the max you'd
  get with concurrency/pipelining. It's an apples-to-apples number across
  stores, not a peak-throughput claim.
- Everything runs on a **single local node** with default settings. This
  measures the data model, not a tuned production deployment. Cassandra in
  particular is built to scale out, which a one-node run can't show.

## Project layout

```
src/
  adapters/
    redis.ts        # hash per record + sorted-set index
    mongo.ts        # _id as key + ts index
    cassandra.ts    # two-table denormalized model
    cql.ts          # cql statements, kept pure so they're unit tested
  workload.ts       # seeded generator: same data/ops for every store
  benchmark.ts      # times each op individually
  stats.ts          # percentiles + throughput
  report.ts         # table / csv / json output
  cli.ts            # arg parsing + wiring
tests/              # workload, stats, runner, cql, report
docker-compose.yml  # redis + mongo + cassandra, local only
```

## Tests

```bash
npm test         # vitest: workload, stats, runner, cql builders, report
npm run typecheck
```

Tests cover the logic that's worth covering — the seeded workload, the
percentile math, the CQL construction, and the report formatting. The full
benchmark runs against real databases; that's the demo, not a unit test.
