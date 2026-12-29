import { store } from "../store/db";
import { Tasks } from "./tasks";

const shared = globalThis as typeof globalThis & { hubTasks?: Tasks };
export const tasks = () => (shared.hubTasks ??= new Tasks(store()));
