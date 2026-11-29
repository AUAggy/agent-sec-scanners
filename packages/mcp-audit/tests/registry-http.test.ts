import { describe, it, expect, vi, afterEach } from "vitest";
import { getJson, MAX_REGISTRY_BYTES } from "../src/registry/http.js";

afterEach(() => vi.unstubAllGlobals());

function fakeResponse(init: { status?: number; headers?: Record<string, string>; body?: unknown }) {
  return {
    ok: (init.status ?? 200) < 400,
    status: init.status ?? 200,
    headers: new Headers(init.headers ?? {}),
    body: init.body ?? null,
  };
}

describe("getJson", () => {
  it("refuses a declared body over the cap", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      fakeResponse({ headers: { "content-length": String(MAX_REGISTRY_BYTES + 1) } })
    ));
    await expect(getJson("https://registry.npmjs.org/x")).rejects.toThrow(/too large/);
  });

  it("refuses a streamed body that crosses the cap", async () => {
    const body = (async function* () {
      yield new Uint8Array(MAX_REGISTRY_BYTES / 2 + 1);
      yield new Uint8Array(MAX_REGISTRY_BYTES / 2 + 1);
    })();
    vi.stubGlobal("fetch", vi.fn(async () => fakeResponse({ body })));
    await expect(getJson("https://registry.npmjs.org/x")).rejects.toThrow(/exceeded/);
  });

  it("refuses redirects", async () => {
    let init: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, i: RequestInit) => {
      init = i;
      return fakeResponse({ body: (async function* () { yield new TextEncoder().encode("{}"); })() });
    }));
    await getJson("https://registry.npmjs.org/x");
    expect(init?.redirect).toBe("error");
  });

  it("parses a normal JSON body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      fakeResponse({ body: (async function* () { yield new TextEncoder().encode('{"ok":true}'); })() })
    ));
    expect((await getJson("https://registry.npmjs.org/x")).body).toEqual({ ok: true });
  });

  it("returns the status without reading a non-ok body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fakeResponse({ status: 404 })));
    expect(await getJson("https://registry.npmjs.org/x")).toEqual({ status: 404 });
  });
});
