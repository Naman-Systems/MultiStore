# MultiStore

**One workload, three data models.** MultiStore benchmarks **Redis** (key-value), **MongoDB** (document) and **Cassandra** (wide-column) on identical data and prints latency percentiles and throughput side by side.

The goal isn't to crown a winner. It's to show *why* each store is fast or slow at an operation, given how it stores and indexes data.

[Quick start](#quick-start) · [Results](#results) · [Data modelling](#data-modelling) · [Limitations](#limitations)

## Highlights

- **Same input for every store.** A seeded generator produces the records and read ids.
- **Real latency distributions.** Every operation is timed individually (p50, p95, p99, mean, ops/sec).
- **Idiomatic modelling per store.** Sorted-set index in Redis, secondary index in MongoDB, query-per-table in Cassandra.
- **Exportable output.** Table, JSON or CSV.

## Quick start

Requires Docker and Node.js 20+.

```bash
docker compose up -d      # Redis, MongoDB, Cassandra (give Cassandra ~40s)
npm install
npm run bench             # default workload against all three
docker compose down       # when you're done
```

See [SETUP.md](SETUP.md) for detailed steps and troubleshooting.

## Usage

```bash
# only some stores
npm run bench -- --store redis,mongo

# change the workload size
npm run bench -- --writes 5000 --point-reads 500 --range-reads 50

# export results
npm run bench -- --format json --out results/run.json
npm run bench -- --format csv  --out results/run.csv
```

| Setting | Default |
|---|---|
| `--writes` | 10,000 |
| `--point-reads` | 1,000 |
| `--range-reads` | 100 (100 rows each) |

Connections default to the Compose stack. Override them with `REDIS_URL`, `MONGO_URL`, `CASSANDRA_CONTACT_POINTS` or `CASSANDRA_DC`.

## The workload

Each record is flat: `id`, `name`, `category`, `value`, `ts`.

| Operation | What it does |
|---|---|
| `write` | Insert N records, one at a time |
| `pointRead` | Fetch a record by `id`, M times |
| `rangeRead` | Fetch the latest K records by `ts`, newest first |

## Data modelling

"Read by id" and "read the latest N" ask different things of a storage engine.

```mermaid
flowchart LR
    W[Seeded workload] --> R & M & C
    subgraph R[Redis]
        R1["hash record:&lt;id&gt;"]
        R2["sorted set records:by_ts"]
    end
    subgraph M[MongoDB]
        M1["collection, _id index"]
        M2["index on ts"]
    end
    subgraph C[Cassandra]
        C1["records_by_id"]
        C2["records_by_time"]
    end
```

| Store | Point read | Range read | Price paid |
|---|---|---|---|
| Redis | `HGETALL record:<id>` | `ZREVRANGE`, then pipelined `HGETALL` per id | You build and maintain the time index |
| MongoDB | Lookup on `_id` | `find().sort({ ts: -1 }).limit(K)` | General-purpose engine overhead, index upkeep |
| Cassandra | `records_by_id` partition | `records_by_time` partition | Every record is written twice |

### Why Cassandra needs two tables

Cassandra filters and sorts efficiently only along the primary key, and the two reads need different keys:

```sql
records_by_id   (id text PRIMARY KEY, ...)                 -- point reads
records_by_time (bucket int, ts bigint, ..., PRIMARY KEY ((bucket), ts))
                WITH CLUSTERING ORDER BY (ts DESC)          -- range reads
```

This is the classic pattern: **model per query, denormalize, and pay on writes.**

The benchmark uses a single `bucket = 0`, so all rows share one partition. That is fine for 10k rows. In production, bucket by hour or day so partitions stay bounded.

## Results

One local run on a single-node stack with default workload sizes. Your numbers will differ, so compare the shape rather than the absolute values.

| Store | Operation | Count | p50 (ms) | p95 (ms) | p99 (ms) | Mean (ms) | Ops/sec |
|---|---|---:|---:|---:|---:|---:|---:|
| Redis | write | 10,000 | **0.234** | **1.199** | **1.847** | **0.390** | **2,566** |
| MongoDB | write | 10,000 | 1.424 | 3.055 | 4.645 | 1.606 | 623 |
| Cassandra | write | 10,000 | 2.491 | 7.087 | 9.976 | 3.089 | 324 |
| Redis | pointRead | 1,000 | **0.110** | **0.469** | **0.651** | **0.170** | **5,867** |
| MongoDB | pointRead | 1,000 | 2.516 | 4.996 | 7.465 | 2.748 | 364 |
| Cassandra | pointRead | 1,000 | 2.822 | 4.552 | 6.022 | 2.994 | 334 |
| Redis | rangeRead | 100 | **3.807** | 7.798 | 12.034 | **4.172** | **240** |
| MongoDB | rangeRead | 100 | 3.953 | **6.247** | **6.806** | 4.216 | 237 |
| Cassandra | rangeRead | 100 | 6.275 | 10.519 | 11.513 | 6.938 | 144 |

### What the numbers say

- **Redis dominates writes and point reads.** Throughput is about 4x MongoDB on writes and 16x on point reads, thanks to simple in-memory operations with no query planning.
- **Range reads erase that lead.** Redis and MongoDB are nearly tied on mean latency, and MongoDB has the better tail. Redis has to fetch ids from the sorted set and then rebuild 100 records from separate hashes.
- **Cassandra has the slowest writes.** Each logical write is two inserts, which is the cost of giving both reads their own key.
- **MongoDB is the flexible middle ground.** Ordinary queries plus proper indexes give reasonable performance without designing a table per query.

| If you need... | Consider |
|---|---|
| Very low latency key lookups | Redis |
| Flexible queries | MongoDB |
| High write volume at scale with known query patterns | Cassandra |

The last row reflects Cassandra's design. This single-node benchmark does not test it.

## Limitations

- **Serial execution.** One operation at a time on a single connection, so `ops/sec` is latency-bound and not peak throughput.
- **Single local node.** Cassandra's horizontal scaling and cluster behaviour are not measured.
- **Default settings.** Durability and consistency defaults differ between stores, so write numbers don't compare equal guarantees.
- **Small samples for range reads.** With 100 operations, p99 is driven by one or two outliers.

## Project layout

```
src/
  adapters/
    redis.ts        # hash per record + sorted-set index
    mongo.ts        # _id as key + ts index
    cassandra.ts    # two-table denormalized model
    cql.ts          # CQL statements, kept pure for unit tests
  workload.ts       # seeded generator
  benchmark.ts      # times each operation individually
  stats.ts          # percentiles + throughput
  report.ts         # table / CSV / JSON output
  cli.ts            # argument parsing + wiring
tests/              # workload, stats, runner, CQL, report
docker-compose.yml  # local Redis, MongoDB, Cassandra
```

## Tests

```bash
npm test            # Vitest unit tests
npm run typecheck
```

Unit tests cover the seeded workload, percentile math, CQL construction and report formatting. The benchmark itself runs against real databases.