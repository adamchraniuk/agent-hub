import "database/preload";

// A test that forgets to name its database must not reach the one that people work with.
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/a-test-names-its-own-database";
