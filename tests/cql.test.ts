import { describe, it, expect } from "vitest";
import {
  KEYSPACE,
  createByTimeCql,
  createByIdCql,
  insertByIdCql,
  insertByTimeCql,
  pointReadCql,
  rangeReadCql,
} from "../src/adapters/cql";

describe("cql builders", () => {
  it("keys the by_id table on id for point reads", () => {
    expect(createByIdCql).toContain("id text PRIMARY KEY");
    expect(pointReadCql).toContain("records_by_id");
    expect(pointReadCql).toContain("WHERE id = ?");
  });

  it("clusters the by_time table on ts descending for range reads", () => {
    expect(createByTimeCql).toContain("PRIMARY KEY ((bucket), ts)");
    expect(createByTimeCql).toContain("CLUSTERING ORDER BY (ts DESC)");
  });

  it("qualifies every statement with the keyspace", () => {
    for (const stmt of [createByIdCql, createByTimeCql, insertByIdCql, insertByTimeCql, pointReadCql]) {
      expect(stmt).toContain(`${KEYSPACE}.`);
    }
  });

  it("inlines a valid limit into the range read", () => {
    expect(rangeReadCql(100)).toContain("LIMIT 100");
    expect(rangeReadCql(100)).toContain("WHERE bucket = ?");
  });

  it("rejects a limit that isn't a positive integer", () => {
    expect(() => rangeReadCql(0)).toThrow();
    expect(() => rangeReadCql(-5)).toThrow();
    expect(() => rangeReadCql(1.5)).toThrow();
  });
});
