import {
  createLxmoneServer
} from "./chunk-2OQUUNHQ.js";
import {
  DEFAULT_BASE_URL
} from "./chunk-VASTI3UJ.js";

// src/http.ts
import http from "http";
import { pathToFileURL } from "url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
var CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, X-API-Key, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400"
};
function applyCors(res) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    res.setHeader(k, v);
  }
}
function sendJsonRpcError(res, httpStatus, code, message, id = null, extraHeaders) {
  if (res.headersSent) return;
  applyCors(res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.statusCode = httpStatus;
  res.end(
    JSON.stringify({
      jsonrpc: "2.0",
      id,
      error: { code, message }
    })
  );
}
function extractClientIp(req) {
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) return realIp.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress || "unknown";
}
function extractApiKey(req) {
  const auth = req.headers["authorization"];
  if (typeof auth === "string") {
    const match = auth.trim().match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  const xKey = req.headers["x-api-key"];
  if (typeof xKey === "string" && xKey.trim()) {
    return xKey.trim();
  }
  return void 0;
}
var SlidingWindowRateLimiter = class {
  constructor(maxRequestsPerMinute) {
    this.maxRequestsPerMinute = maxRequestsPerMinute;
    this.cleanupTimer = setInterval(() => this.prune(), 6e4);
    this.cleanupTimer.unref();
  }
  maxRequestsPerMinute;
  buckets = /* @__PURE__ */ new Map();
  windowMs = 6e4;
  cleanupTimer;
  check(ip) {
    if (this.maxRequestsPerMinute <= 0) return { allowed: true, retryAfterSec: 0 };
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(ip) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequestsPerMinute) {
      this.buckets.set(ip, recent);
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1e3));
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    this.buckets.set(ip, recent);
    return { allowed: true, retryAfterSec: 0 };
  }
  prune() {
    const cutoff = Date.now() - this.windowMs;
    for (const [ip, list] of this.buckets.entries()) {
      const kept = list.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        this.buckets.delete(ip);
      } else {
        this.buckets.set(ip, kept);
      }
    }
  }
  close() {
    clearInterval(this.cleanupTimer);
    this.buckets.clear();
  }
};
var PayloadTooLargeError = class extends Error {
  constructor(limit) {
    super(`Request body exceeds ${limit} bytes`);
  }
};
function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"] || "0");
    if (Number.isFinite(declared) && declared > maxBytes) {
      reject(new PayloadTooLargeError(maxBytes));
      return;
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new PayloadTooLargeError(maxBytes));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}
function extractRpcMeta(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { id: null, method: Array.isArray(body) ? "batch" : "unknown" };
  }
  const obj = body;
  const rawId = obj.id;
  const id = typeof rawId === "string" || typeof rawId === "number" ? rawId : null;
  const method = typeof obj.method === "string" ? obj.method : "unknown";
  let tool;
  if (method === "tools/call" && obj.params && typeof obj.params === "object") {
    const name = obj.params.name;
    if (typeof name === "string") tool = name;
  }
  return { id, method, tool };
}
function createRemoteMcpHttpServer(opts = {}) {
  const upstreamBaseUrl = (opts.upstreamBaseUrl || process.env.LXMONE_UPSTREAM_BASE_URL || DEFAULT_BASE_URL).trim();
  const rateLimitRpm = opts.rateLimitRpm ?? Number(process.env.MCP_RATE_LIMIT_RPM || "60");
  const maxBodyBytes = opts.maxBodyBytes ?? Number(process.env.MCP_MAX_BODY_BYTES || String(2 * 1024 * 1024));
  const enableLogs = opts.enableRequestLogs ?? process.env.MCP_REQUEST_LOGS !== "0";
  const rateLimiter = new SlidingWindowRateLimiter(Number.isFinite(rateLimitRpm) ? rateLimitRpm : 60);
  const server = http.createServer(async (req, res) => {
    const startedAt = Date.now();
    const rawUrl = req.url || "/";
    const pathname = rawUrl.split("?")[0] || "/";
    const method = (req.method || "GET").toUpperCase();
    if (pathname === "/health" && method === "GET") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(
        JSON.stringify({
          status: "ok",
          service: "lxmone-mcp-remote",
          mode: "stateless-streamable-http",
          endpoint: "https://lxmone.xyz/mcp"
        })
      );
      return;
    }
    if (pathname !== "/mcp" && pathname !== "/mcp/") {
      applyCors(res);
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Not Found", mcp_endpoint: "/mcp" }));
      return;
    }
    applyCors(res);
    if (method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (method !== "POST") {
      sendJsonRpcError(
        res,
        405,
        -32e3,
        "Method not allowed: stateless MCP Streamable HTTP endpoint accepts POST and OPTIONS.",
        null,
        { Allow: "POST, OPTIONS" }
      );
      return;
    }
    const clientIp = extractClientIp(req);
    const rate = rateLimiter.check(clientIp);
    if (!rate.allowed) {
      sendJsonRpcError(
        res,
        429,
        -32029,
        "Rate limit exceeded. Please retry shortly.",
        null,
        { "Retry-After": String(rate.retryAfterSec) }
      );
      return;
    }
    let rawBody;
    try {
      rawBody = await readRawBody(req, maxBodyBytes);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJsonRpcError(res, 413, -32600, err.message);
        return;
      }
      sendJsonRpcError(res, 400, -32700, "Failed to read request body");
      return;
    }
    let parsedBody;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      sendJsonRpcError(res, 400, -32700, "Parse error: invalid JSON body");
      return;
    }
    const accept = String(req.headers["accept"] || "");
    if (!accept.toLowerCase().includes("application/json")) {
      req.headers["accept"] = "application/json, text/event-stream";
    }
    const apiKey = extractApiKey(req);
    const meta = extractRpcMeta(parsedBody);
    const mcpServer = createLxmoneServer({
      mode: "remote",
      apiKey,
      fixedBaseUrl: upstreamBaseUrl
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: void 0,
      enableJsonResponse: true
    });
    let closed = false;
    const cleanup = async () => {
      if (closed) return;
      closed = true;
      await Promise.allSettled([transport.close(), mcpServer.close()]);
    };
    res.on("close", () => {
      void cleanup();
    });
    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (enableLogs) {
        console.error(
          JSON.stringify({
            ts: (/* @__PURE__ */ new Date()).toISOString(),
            level: "error",
            rpc: meta.method,
            tool: meta.tool,
            error: msg.slice(0, 300)
          })
        );
      }
      sendJsonRpcError(res, 500, -32603, "Internal server error while processing MCP request", meta.id);
    } finally {
      await cleanup();
      if (enableLogs) {
        console.log(
          JSON.stringify({
            ts: (/* @__PURE__ */ new Date()).toISOString(),
            method,
            path: pathname,
            rpc: meta.method,
            tool: meta.tool,
            status: res.statusCode,
            ms: Date.now() - startedAt,
            auth: Boolean(apiKey)
          })
        );
      }
    }
  });
  server.requestTimeout = 33e4;
  server.headersTimeout = 3e4;
  server.keepAliveTimeout = 65e3;
  return {
    server,
    close: async () => {
      rateLimiter.close();
      await new Promise((resolve) => server.close(() => resolve()));
    }
  };
}
var isEntrypoint = typeof process.argv[1] === "string" && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isEntrypoint) {
  const host = (process.env.HOST || "0.0.0.0").trim();
  const port = Number(process.env.PORT || "8092");
  const { server, close } = createRemoteMcpHttpServer();
  server.listen(port, host, () => {
    console.log(
      JSON.stringify({
        ts: (/* @__PURE__ */ new Date()).toISOString(),
        event: "listening",
        service: "lxmone-mcp-remote",
        host,
        port,
        mode: "stateless-streamable-http"
      })
    );
  });
  const shutdown = (signal) => {
    console.log(JSON.stringify({ ts: (/* @__PURE__ */ new Date()).toISOString(), event: "shutdown", signal }));
    void close().finally(() => process.exit(0));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
export {
  createRemoteMcpHttpServer
};
