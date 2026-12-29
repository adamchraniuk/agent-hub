/** The host alone, because an address can hold names, searches and tokens that the model must not get. */
export function hostOf(address: string): string | undefined {
  try {
    return new URL(address.includes("://") ? address : `http://${address}`).hostname || undefined;
  } catch {
    return undefined;
  }
}
