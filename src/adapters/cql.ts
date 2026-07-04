// CQL statements for the Cassandra adapter, kept separate from the driver code
// so the query building can be unit tested without a running cluster.
//
// The interesting bit: Cassandra can only filter/sort efficiently on the
// primary key, and a table has exactly one. Our two read patterns want
// different keys:
//   - point read by id        -> id must be the partition key
//   - "last N by ts"          -> ts must be a clustering column, ordered DESC
// You can't have both in one table, so we denormalize into two tables and write
// to both. That's the classic Cassandra trade-off: model per query, pay for it
// on writes. See README for the production caveat about the time bucket.

export const KEYSPACE = "multistore";

// records_by_time is one wide partition here. Fine for a benchmark; in
// production you'd bucket by day/hour so a partition never grows unbounded.
export const TIME_BUCKET = 0;

export function createKeyspaceCql(replicationFactor = 1): string {
  return (
    `CREATE KEYSPACE IF NOT EXISTS ${KEYSPACE} ` +
    `WITH replication = {'class': 'SimpleStrategy', 'replication_factor': ${replicationFactor}}`
  );
}

export const dropByIdCql = `DROP TABLE IF EXISTS ${KEYSPACE}.records_by_id`;
export const dropByTimeCql = `DROP TABLE IF EXISTS ${KEYSPACE}.records_by_time`;

export const createByIdCql =
  `CREATE TABLE IF NOT EXISTS ${KEYSPACE}.records_by_id (` +
  `id text PRIMARY KEY, name text, category text, value int, ts bigint)`;

export const createByTimeCql =
  `CREATE TABLE IF NOT EXISTS ${KEYSPACE}.records_by_time (` +
  `bucket int, ts bigint, id text, name text, category text, value int, ` +
  `PRIMARY KEY ((bucket), ts)) WITH CLUSTERING ORDER BY (ts DESC)`;

export const insertByIdCql =
  `INSERT INTO ${KEYSPACE}.records_by_id (id, name, category, value, ts) VALUES (?, ?, ?, ?, ?)`;

export const insertByTimeCql =
  `INSERT INTO ${KEYSPACE}.records_by_time (bucket, ts, id, name, category, value) VALUES (?, ?, ?, ?, ?, ?)`;

export const pointReadCql =
  `SELECT id, name, category, value, ts FROM ${KEYSPACE}.records_by_id WHERE id = ?`;

// LIMIT can't be a bind parameter in older CQL grammars, so we inline it — but
// only after checking it's a plain positive integer, so nothing untrusted ever
// reaches the statement.
export function rangeReadCql(limit: number): string {
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new Error(`range limit must be a positive integer, got ${limit}`);
  }
  return (
    `SELECT id, name, category, value, ts FROM ${KEYSPACE}.records_by_time ` +
    `WHERE bucket = ? LIMIT ${limit}`
  );
}
