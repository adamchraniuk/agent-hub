import { useState } from "react";

/** One thing at a time that changes the data, with its failure as a text for the person. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** False when it failed. */
  async function run(work: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await work();
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError("") };
}
