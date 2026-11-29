// src/registry/http.ts
//
// The only outbound HTTP in this pack. Registry responses are untrusted
// input: redirects are refused (the host is pinned) and the body is bounded
// so a chunked or oversized response cannot exhaust memory.

export const TIMEOUT_MS = 5000;

/** Full packuments are large: `@types/node` is ~11 MB, `react` ~7 MB. */
export const MAX_REGISTRY_BYTES = 20 * 1024 * 1024;

export async function getJson(url: string): Promise<{ status: number; body?: unknown }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" });
  if (!res.ok) return { status: res.status };

  const declared = Number(res.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_REGISTRY_BYTES) {
    throw new Error(`registry response too large (${declared} bytes; limit ${MAX_REGISTRY_BYTES})`);
  }
  if (!res.body) throw new Error(`registry returned ${res.status} with an empty body`);

  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.byteLength;
    if (total > MAX_REGISTRY_BYTES) {
      throw new Error(`registry response exceeded ${MAX_REGISTRY_BYTES} bytes`);
    }
    chunks.push(chunk);
  }
  return { status: res.status, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
}
