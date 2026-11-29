// src/mcp-server.ts
//
// Shared MCP server scaffolding. Encodes the family conventions: stdio
// transport only, flat tool array, JSON/text tool responses, errors returned
// as isError content (never thrown to the transport), and a single startup
// line to stderr.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Tool["inputSchema"];
  /** Handles a tool call; the returned string becomes the text response. */
  handler: (args: Record<string, unknown>) => Promise<string>;
}

export interface McpServerConfig {
  name: string;
  version: string;
  tools: McpToolDef[];
  /** Single line written to stderr once the stdio transport is connected. */
  startupLine: string;
}

export interface McpServerHandle {
  server: Server;
  /** Connect the stdio transport and print the startup line. */
  start: () => Promise<void>;
}

/** Reject arguments the tool's schema does not declare, and primitive type
 * mismatches. The SDK validates the request envelope, not tool arguments. */
export function validateToolArgs(
  inputSchema: Tool["inputSchema"],
  args: Record<string, unknown>
): string | null {
  const schema = inputSchema as {
    properties?: Record<string, { type?: string | string[] }>;
  };
  const properties = schema.properties ?? {};

  for (const key of Object.keys(args)) {
    if (!Object.prototype.hasOwnProperty.call(properties, key)) return `unknown argument '${key}'`;
    const declared = properties[key].type;
    const types = Array.isArray(declared) ? declared : declared ? [declared] : [];
    if (types.length && !types.some(type => matchesType(type, args[key]))) {
      return `argument '${key}' must be ${types.join(" or ")}`;
    }
  }
  return null;
}

function matchesType(type: string, value: unknown): boolean {
  switch (type) {
    case "string": return typeof value === "string";
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "boolean": return typeof value === "boolean";
    case "array": return Array.isArray(value);
    case "object": return typeof value === "object" && value !== null && !Array.isArray(value);
    default: return true; // unknown schema type: do not over-reject
  }
}

export function createMcpServer(config: McpServerConfig): McpServerHandle {
  const server = new Server(
    { name: config.name, version: config.version },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: config.tools.map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      const tool = config.tools.find(t => t.name === name);
      if (!tool) throw new Error(`Unknown tool: ${name}`);
      const invalid = validateToolArgs(tool.inputSchema, args ?? {});
      if (invalid) throw new Error(`Invalid arguments: ${invalid}`);
      const text = await tool.handler(args ?? {});
      return {
        content: [{ type: "text" as const, text }],
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: `Error: ${(error as Error).message}`,
        }],
        isError: true,
      };
    }
  });

  return {
    server,
    start: async () => {
      const transport = new StdioServerTransport();
      await server.connect(transport);
      console.error(config.startupLine);
    },
  };
}
