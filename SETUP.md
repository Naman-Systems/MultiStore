# Setup

Step-by-step to get MultiStore running from a fresh clone. Should take under 10
minutes, most of it waiting for Cassandra to boot.

## Prerequisites

- **Node.js 20+** and npm — `node --version`
- **Docker** with Compose v2 — `docker compose version`

That's all. No cloud accounts, no local database installs — the three stores run
in containers.

## 1. Install dependencies

```bash
npm install
```

## 2. Start the databases

```bash
docker compose up -d
```

This starts Redis, Mongo, and Cassandra. Redis and Mongo are ready in a couple
of seconds; **Cassandra takes ~40 seconds** to accept connections on first boot.

Check they're healthy before running the benchmark:

```bash
docker compose ps
```

Wait until the `cassandra` service shows `(healthy)`. If you run the benchmark
too early, Cassandra is simply skipped with a message — Redis and Mongo still run.

## 3. Run the benchmark

```bash
npm run bench
```

Default workload: 10,000 writes, 1,000 point reads, 100 range reads, against all
three stores. Output is a table on stdout; progress goes to stderr.

## 4. Tear down

```bash
docker compose down
```

Add `-v` if you also want to drop the container volumes.

## Command reference

```bash
# only some stores
npm run bench -- --store redis,mongo

# tune the workload
npm run bench -- --writes 5000 --point-reads 500 --range-reads 50 --range-size 100

# fix the seed (default 1) for a repeatable dataset
npm run bench -- --seed 42

# export instead of a table
npm run bench -- --format json --out results/run.json
npm run bench -- --format csv  --out results/run.csv
```

Run `npm run bench -- --help` for the full list.

## Configuration

Connection settings default to the compose stack. Override with env vars if your
databases live elsewhere:

| Variable                    | Default                     | Used by   |
|-----------------------------|-----------------------------|-----------|
| `REDIS_URL`                 | `redis://localhost:6379`    | Redis     |
| `MONGO_URL`                 | `mongodb://localhost:27017` | Mongo     |
| `CASSANDRA_CONTACT_POINTS`  | `localhost:9042`            | Cassandra |
| `CASSANDRA_DC`              | `datacenter1`               | Cassandra |

Example:

```bash
REDIS_URL=redis://my-redis:6379 npm run bench -- --store redis
```

## Development

```bash
npm test          # run the unit tests (no databases needed)
npm run test:watch
npm run typecheck  # tsc --noEmit
```

## Troubleshooting

**A store is "skipped".** It wasn't reachable. Check `docker compose ps` — for
Cassandra, give it more time to reach `(healthy)`.

**Port already in use (6379 / 27017 / 9042).** You already have that database
running locally. Either stop it, or point MultiStore at it and drop that service
from `docker-compose.yml`.

**Cassandra keeps restarting.** It needs a bit of memory. The compose file caps
the heap at 512M; if the container is OOM-killed, raise `MAX_HEAP_SIZE` or free
up RAM.

**Numbers look different from the README.** Expected — they depend on your
machine. The *shape* of the results (which store wins which operation) is the
takeaway, not the absolute values.
