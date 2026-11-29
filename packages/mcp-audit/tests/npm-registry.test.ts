import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { parsePackument, isValidVersion, lookupPackage } from "../src/registry/npm.js";

const packument = JSON.parse(
  readFileSync(new URL("./fixtures/packument.json", import.meta.url), "utf-8")
);

describe("parsePackument", () => {
  it("extracts version, maintainers, publish date, and install-script flag", () => {
    const info = parsePackument("example-tools-mcp", packument, false);
    expect(info).toEqual({
      name: "example-tools-mcp",
      exists: true,
      latestVersion: "0.3.1",
      maintainerCount: 1,
      lastPublishDate: "2024-09-02T10:00:00.000Z",
      hasInstallScript: true,
      hasProvenance: false,
    });
  });

  it("carries an inconclusive provenance check as undefined", () => {
    expect(parsePackument("example-tools-mcp", packument, undefined).hasProvenance).toBeUndefined();
  });

  it("handles a minimal packument without crashing", () => {
    const info = parsePackument("x", {}, undefined);
    expect(info.exists).toBe(true);
    expect(info.latestVersion).toBeUndefined();
    expect(info.hasInstallScript).toBe(false);
  });
});

describe("isValidVersion", () => {
  it("accepts published semver and rejects path-like values", () => {
    expect(isValidVersion("1.2.3")).toBe(true);
    expect(isValidVersion("1.2.3-rc.1+build.5")).toBe(true);
    expect(isValidVersion("x/../../../../../")).toBe(false);
    expect(isValidVersion("latest")).toBe(false);
    expect(isValidVersion(42)).toBe(false);
  });
});

describe("lookupPackage provenance", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a malformed dist-tags.latest instead of interpolating it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({ "dist-tags": { latest: "x/../../../../../" } }), { status: 200 })
    ));
    await expect(lookupPackage("evil-mcp")).rejects.toThrow(/malformed dist-tags\.latest/);
  });

  it("encodes the version and treats an attestations array as provenance", async () => {
    const urls: string[] = [];
    const responses = [
      new Response(JSON.stringify(packument), { status: 200 }),
      new Response(JSON.stringify({ attestations: [] }), { status: 200 }),
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      urls.push(String(url));
      return responses.shift()!;
    }));

    const info = await lookupPackage("example-tools-mcp");
    expect(info.hasProvenance).toBe(true);
    expect(new URL(urls[1]).pathname).toMatch(/^\/-\/npm\/v1\/attestations\//);
    expect(urls[1]).toContain(`@${encodeURIComponent("0.3.1")}`);
  });

  it("does not treat a bare 200 as provenance", async () => {
    const responses = [
      new Response(JSON.stringify(packument), { status: 200 }),
      new Response(JSON.stringify({}), { status: 200 }),
    ];
    vi.stubGlobal("fetch", vi.fn(async () => responses.shift()!));

    expect((await lookupPackage("example-tools-mcp")).hasProvenance).toBe(false);
  });
});
