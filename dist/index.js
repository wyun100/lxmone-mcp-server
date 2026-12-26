#!/usr/bin/env node
import {
  createLxmoneServer
} from "./chunk-2OQUUNHQ.js";
import "./chunk-VASTI3UJ.js";

// src/index.ts
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
async function main() {
  const server = createLxmoneServer({ mode: "stdio" });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
main().catch((err) => {
  console.error("[lxmone-mcp-server] Fatal error:", err);
  process.exit(1);
});
