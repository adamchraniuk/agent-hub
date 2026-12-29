export async function fetchText(url: string, attempts = 3, timeoutMs = 20_000): Promise<string> {
  return new TextDecoder().decode(await fetchBytes(url, attempts, timeoutMs));
}

export async function fetchBytes(url: string, attempts = 3, timeoutMs = 20_000): Promise<Uint8Array> {
  let failure: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (parcel demo)" },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "follow",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      failure = error;
    }
  }
  throw new Error(`${new URL(url).hostname}: ${failure instanceof Error ? failure.message : String(failure)}`);
}

export const withQuery = (url: string, query: Record<string, string | number>) =>
  `${url}?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`;
