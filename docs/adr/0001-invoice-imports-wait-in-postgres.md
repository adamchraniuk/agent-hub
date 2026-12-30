# Invoice imports wait in Postgres, not in Redis

The hub queues its tasks with BullMQ on Redis, but the accounting agent keeps its import jobs in a table of its own schema. The agent must also work without the hub, with nothing but the database, the login service and a model. One queue in Postgres works the same in both cases; BullMQ would make Redis a requirement of the standalone agent, and supporting both would mean two queues to test. Conversations still go through the hub's queue.
