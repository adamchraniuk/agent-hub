/** Named in an app's bunfig.toml. Stops the Postgres of its tests after the last file. */
import { afterAll } from "bun:test";
import { stopTestDatabases } from "./testing";

afterAll(stopTestDatabases);
