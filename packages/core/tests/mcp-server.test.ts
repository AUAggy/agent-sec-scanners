import { describe, it, expect, vi } from "vitest";
import { createMcpServer, validateToolArgs } from "../src/mcp-server.js";

describe("createMcpServer", () => {
  it("constructs a server handle without connecting a transport", () => {
    const handle = createMcpServer({
      name: "test-pack",
      version: "0.0.0",
      startupLine: "[test-pack] MCP server running",
      tools: [
        {
          name: "audit",
          description: "Run the audit.",
          inputSchema: { type: "object", properties: {} },
          handler: vi.fn(async () => "ok"),
        },
      ],
    });
    expect(handle.server).toBeDefined();
    expect(typeof handle.start).toBe("function");
  });
});

describe("validateToolArgs", () => {
  const schema = {
    type: "object" as const,
    properties: {
      title: { type: "string" },
      hoursBack: { type: "number" },
      includeManifests: { type: "boolean" },
    },
  };

  it("accepts declared arguments of the right type", () => {
    expect(validateToolArgs(schema, { title: "t", hoursBack: 24, includeManifests: true })).toBeNull();
  });

  it("rejects an undeclared argument", () => {
    expect(validateToolArgs(schema, { baselinePath: "/tmp/x" })).toBe("unknown argument 'baselinePath'");
  });

  it("rejects a primitive type mismatch", () => {
    expect(validateToolArgs(schema, { hoursBack: "24" })).toBe("argument 'hoursBack' must be number");
    expect(validateToolArgs(schema, { includeManifests: 1 })).toBe("argument 'includeManifests' must be boolean");
  });

  it("rejects NaN, which JSON cannot carry but a client library can", () => {
    expect(validateToolArgs(schema, { hoursBack: Number.NaN })).toBe("argument 'hoursBack' must be number");
  });
});
