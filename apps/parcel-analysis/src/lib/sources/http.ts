export async function fetchText(url: string, attempts = 3, timeoutMs = 20_000): Promise<string> {
  return new TextDecoder().decode(await fetchBytes(url, attempts, timeoutMs));
}

/** The services asked here are fixed and official. A register answers with a few megabytes at most. */
const MAX_BYTES = 40_000_000;

async function limited(response: Response): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of (response.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > MAX_BYTES) throw new Error(`larger than ${MAX_BYTES / 1_000_000} MB`);
    parts.push(part);
  }
  return new Uint8Array(Buffer.concat(parts));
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
      return await limited(response);
    } catch (error) {
      failure = error;
    }
  }
  throw new Error(`${new URL(url).hostname}: ${failure instanceof Error ? failure.message : String(failure)}`);
}

export const withQuery = (url: string, query: Record<string, string | number>) =>
  `${url}?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`;
