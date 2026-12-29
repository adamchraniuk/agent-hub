import { test as base } from "@playwright/test";
import { stateOf } from "./setup";

export const test = base.extend({ storageState: ({}, use, info) => use(stateOf(info.parallelIndex)) });
