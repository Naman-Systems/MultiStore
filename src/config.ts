// Connection settings. Defaults match the local docker-compose stack, so a
// fresh checkout works with no env vars. Override any of these to point at a
// different host.
export const config = {
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  mongoUrl: process.env.MONGO_URL ?? "mongodb://localhost:27017",
  cassandra: {
    contactPoints: (process.env.CASSANDRA_CONTACT_POINTS ?? "localhost:9042").split(","),
    localDataCenter: process.env.CASSANDRA_DC ?? "datacenter1",
  },
};
