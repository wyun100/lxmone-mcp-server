import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export const PRIVATE_OR_LOOPBACK_ERROR =
  "Private or loopback URLs are not permitted on the remote MCP server. Pass a public HTTPS URL.";

export const URL_CREDENTIALS_ERROR =
  "Credentials in URLs are not permitted on the remote MCP server. Pass a public HTTPS URL.";

export const FETCH_IMAGE_GENERIC_ERROR = "Failed to fetch public source image URL.";

export class UnsafePublicUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafePublicUrlError";
  }
}

export interface LookupRecord {
  address: string;
  family: 4 | 6;
}

export type LookupAllFn = (host: string) => Promise<LookupRecord[]>;

function createBlockedIpv4List(): net.BlockList {
  const list = new net.BlockList();

  // IPv4 non-public / special-use / metadata / private subnets
  list.addSubnet("0.0.0.0", 8, "ipv4"); // Unspecified / "this network"
  list.addSubnet("10.0.0.0", 8, "ipv4"); // RFC 1918 private
  list.addSubnet("100.64.0.0", 10, "ipv4"); // RFC 6598 CGNAT & Alibaba Cloud IMDS (100.100.100.200)
  list.addSubnet("127.0.0.0", 8, "ipv4"); // Loopback
  list.addSubnet("169.254.0.0", 16, "ipv4"); // Link-local & AWS/GCP/Azure IMDS (169.254.169.254)
  list.addSubnet("172.16.0.0", 12, "ipv4"); // RFC 1918 private / Docker bridges
  list.addSubnet("192.0.0.0", 24, "ipv4"); // IETF protocol assignments
  list.addSubnet("192.0.2.0", 24, "ipv4"); // TEST-NET-1
  list.addSubnet("192.88.99.0", 24, "ipv4"); // 6to4 relay anycast
  list.addSubnet("192.168.0.0", 16, "ipv4"); // RFC 1918 private / Docker sub2api_default
  list.addSubnet("198.18.0.0", 15, "ipv4"); // Benchmarking / Fake-IP
  list.addSubnet("198.51.100.0", 24, "ipv4"); // TEST-NET-2
  list.addSubnet("203.0.113.0", 24, "ipv4"); // TEST-NET-3
  list.addSubnet("224.0.0.0", 4, "ipv4"); // Multicast
  list.addSubnet("240.0.0.0", 4, "ipv4"); // Reserved & broadcast

  return list;
}

function createBlockedIpv6List(): net.BlockList {
  const list = new net.BlockList();

  // IPv6 non-public / loopback / mapped / NAT64 / tunneling / private subnets.
  // Kept separate from BLOCKED_IPV4_LIST because Node's BlockList maps IPv4 lookups
  // onto ::ffff:0:0/96 when IPv4 and IPv6 rules share one BlockList instance.
  list.addSubnet("::", 96, "ipv6"); // Covers ::/128, ::1/128, and legacy IPv4-compatible ::a.b.c.d
  list.addSubnet("::ffff:0:0", 96, "ipv6"); // IPv4-mapped IPv6 (e.g. ::ffff:7f00:1)
  list.addSubnet("::ffff:0:0:0", 96, "ipv6"); // IPv4-translated RFC 2765
  list.addSubnet("64:ff9b::", 96, "ipv6"); // NAT64 well-known prefix (e.g. 64:ff9b::7f00:1)
  list.addSubnet("64:ff9b:1::", 48, "ipv6"); // NAT64 local-use RFC 8215
  list.addSubnet("100::", 64, "ipv6"); // Discard-only RFC 6666
  list.addSubnet("2001::", 32, "ipv6"); // Teredo tunneling
  list.addSubnet("2001:2::", 48, "ipv6"); // Benchmarking
  list.addSubnet("2001:10::", 28, "ipv6"); // ORCHID
  list.addSubnet("2001:20::", 28, "ipv6"); // ORCHIDv2
  list.addSubnet("2001:db8::", 32, "ipv6"); // Documentation
  list.addSubnet("2002::", 16, "ipv6"); // 6to4 tunneling
  list.addSubnet("fc00::", 7, "ipv6"); // Unique local address (ULA)
  list.addSubnet("fe80::", 10, "ipv6"); // Link-local
  list.addSubnet("fec0::", 10, "ipv6"); // Deprecated site-local
  list.addSubnet("ff00::", 8, "ipv6"); // Multicast

  return list;
}

const BLOCKED_IPV4_LIST = createBlockedIpv4List();
const BLOCKED_IPV6_LIST = createBlockedIpv6List();

export function isBlockedIp(rawIp: string): boolean {
  const clean = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!clean || clean.includes("%")) {
    return true;
  }
  const family = net.isIP(clean);
  if (family === 4) {
    return BLOCKED_IPV4_LIST.check(clean, "ipv4");
  }
  if (family === 6) {
    return BLOCKED_IPV6_LIST.check(clean, "ipv6");
  }
  return true;
}

function normalizeHostname(rawHostname: string): string {
  const stripped = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!stripped || stripped.includes("%")) {
    throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
  }
  // Strip all trailing FQDN dots (e.g. "localhost." -> "localhost", "127.0.0.1." -> "127.0.0.1")
  const host = stripped.replace(/\.+$/, "");
  if (!host) {
    throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
  }
  return host;
}

function isBlockedHostname(host: string): boolean {
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "metadata" ||
    host === "metadata.google.internal"
  );
}

export function assertSafePublicUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new UnsafePublicUrlError(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new UnsafePublicUrlError(
      `Unsupported URL scheme '${parsed.protocol}'. Use a public https:// URL.`
    );
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new UnsafePublicUrlError(URL_CREDENTIALS_ERROR);
  }
  const host = normalizeHostname(parsed.hostname);
  if (isBlockedHostname(host)) {
    throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
  }
  if (net.isIP(host) !== 0) {
    if (isBlockedIp(host)) {
      throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
    }
  }
  return parsed.toString();
}

async function defaultLookupAll(host: string): Promise<LookupRecord[]> {
  const results = await dns.lookup(host, { all: true, verbatim: true });
  return results
    .filter((r) => r.family === 4 || r.family === 6)
    .map((r) => ({ address: r.address, family: r.family as 4 | 6 }));
}

export interface ResolvedPublicHost {
  url: URL;
  host: string;
  address: string;
  family: 4 | 6;
}

export async function resolveAndValidatePublicHost(
  rawUrl: string,
  lookupFn: LookupAllFn = defaultLookupAll
): Promise<ResolvedPublicHost> {
  const safeStr = assertSafePublicUrl(rawUrl);
  const parsed = new URL(safeStr);
  const host = normalizeHostname(parsed.hostname);

  const ipFamily = net.isIP(host);
  if (ipFamily === 4 || ipFamily === 6) {
    if (isBlockedIp(host)) {
      throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
    }
    return { url: parsed, host, address: host, family: ipFamily };
  }

  let records: LookupRecord[];
  try {
    records = await lookupFn(host);
  } catch {
    throw new Error(FETCH_IMAGE_GENERIC_ERROR);
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(FETCH_IMAGE_GENERIC_ERROR);
  }

  // Every resolved A/AAAA record must be public (defends against split-horizon / mixed DNS records)
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
    }
  }

  const preferred = records.find((r) => r.family === 4) || records[0];
  return {
    url: parsed,
    host,
    address: preferred.address,
    family: preferred.family,
  };
}

export async function assertSafePublicUrlAsync(
  rawUrl: string,
  lookupFn: LookupAllFn = defaultLookupAll
): Promise<string> {
  const resolved = await resolveAndValidatePublicHost(rawUrl, lookupFn);
  return resolved.url.toString();
}

export interface SafeFetchPublicImageOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  lookupFn?: LookupAllFn;
  /** Internal test hook only: allows skipping IP block check ONLY when explicitly testing redirect/size/type mechanics on localhost. Never exposed in production callers. */
  allowPrivateTargetForUnitTest?: boolean;
}

function isDisallowedImageContentType(contentType: string): boolean {
  const normalized = contentType.split(";")[0].trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith("image/")) return false;
  if (normalized === "application/octet-stream" || normalized === "binary/octet-stream") return false;
  return (
    normalized.startsWith("text/") ||
    normalized === "application/json" ||
    normalized === "application/xml" ||
    normalized === "application/xhtml+xml" ||
    normalized.endsWith("+json") ||
    normalized.endsWith("+xml")
  );
}

interface HopResult {
  redirectLocation?: string;
  bytes?: Uint8Array<ArrayBuffer>;
  mime?: string;
}

function requestSingleHop(
  resolved: ResolvedPublicHost,
  timeoutMs: number,
  maxBytes: number
): Promise<HopResult> {
  return new Promise((resolve, reject) => {
    const isHttps = resolved.url.protocol === "https:";
    const transport = isHttps ? https : http;
    const port = resolved.url.port ? Number(resolved.url.port) : isHttps ? 443 : 80;
    const pathAndQuery = `${resolved.url.pathname || "/"}${resolved.url.search || ""}`;
    const isLiteralIp = net.isIP(resolved.host) !== 0;

    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (err: Error | null, value?: HopResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (err) reject(err);
      else resolve(value!);
    };

    const pinnedLookup = (
      _hostname: string,
      options: unknown,
      callback: (...args: unknown[]) => void
    ) => {
      // Handle both Node 18/20/22 single-address and `{ all: true }` (autoSelectFamily) lookup signatures.
      const cb = typeof options === "function" ? (options as (...args: unknown[]) => void) : callback;
      const wantsAll = typeof options === "object" && options !== null && (options as { all?: boolean }).all === true;
      if (wantsAll) {
        cb(null, [{ address: resolved.address, family: resolved.family }]);
      } else {
        cb(null, resolved.address, resolved.family);
      }
    };

    const req = transport.request(
      {
        hostname: resolved.host,
        port,
        path: pathAndQuery,
        method: "GET",
        headers: {
          Host: resolved.url.host,
          "User-Agent": "lxmone-mcp-server/0.3.0",
          Accept: "image/*,*/*;q=0.8",
        },
        servername: isHttps && !isLiteralIp ? resolved.host : undefined,
        lookup: pinnedLookup as never,
      },
      (res) => {
        const status = res.statusCode || 0;

        // Manual redirect handling: never follow automatically without re-validating target host/IP
        if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
          const location = res.headers.location;
          res.resume();
          if (!location || typeof location !== "string") {
            finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
            return;
          }
          finish(null, { redirectLocation: location });
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
          return;
        }

        const rawContentType = typeof res.headers["content-type"] === "string" ? res.headers["content-type"] : "";
        if (isDisallowedImageContentType(rawContentType)) {
          res.destroy();
          finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
          return;
        }

        const declaredLength = Number(res.headers["content-length"] || "0");
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
          res.destroy();
          finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;

        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            req.destroy();
            finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          const out = new Uint8Array(new ArrayBuffer(buf.byteLength));
          out.set(buf);
          const mime = rawContentType.split(";")[0].trim() || "image/png";
          finish(null, { bytes: out, mime });
        });

        res.on("error", () => {
          finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
        });
      }
    );

    timer = setTimeout(() => {
      req.destroy();
      finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
    }, Math.max(100, timeoutMs));
    timer.unref?.();

    req.on("error", () => {
      finish(new Error(FETCH_IMAGE_GENERIC_ERROR));
    });

    req.end();
  });
}

export async function safeFetchPublicImage(
  rawUrl: string,
  opts: SafeFetchPublicImageOptions = {}
): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string }> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const maxBytes = opts.maxBytes ?? 20 * 1024 * 1024;
  const maxRedirects = opts.maxRedirects ?? 3;
  const lookupFn = opts.lookupFn ?? defaultLookupAll;
  const deadline = Date.now() + timeoutMs;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error(FETCH_IMAGE_GENERIC_ERROR);
    }

    let resolved: ResolvedPublicHost;
    if (opts.allowPrivateTargetForUnitTest && hop === 0) {
      const parsed = new URL(currentUrl.trim());
      const host = normalizeHostname(parsed.hostname);
      const fam = net.isIP(host);
      resolved = {
        url: parsed,
        host,
        address: fam ? host : "127.0.0.1",
        family: fam === 6 ? 6 : 4,
      };
    } else {
      resolved = await resolveAndValidatePublicHost(currentUrl, lookupFn);
    }

    const result = await requestSingleHop(resolved, remainingMs, maxBytes);
    if (result.redirectLocation !== undefined) {
      if (hop >= maxRedirects) {
        throw new Error(FETCH_IMAGE_GENERIC_ERROR);
      }
      try {
        currentUrl = new URL(result.redirectLocation, currentUrl).toString();
      } catch {
        throw new Error(FETCH_IMAGE_GENERIC_ERROR);
      }
      continue;
    }

    if (!result.bytes) {
      throw new Error(FETCH_IMAGE_GENERIC_ERROR);
    }
    return { bytes: result.bytes, mime: result.mime || "image/png" };
  }

  throw new Error(FETCH_IMAGE_GENERIC_ERROR);
}
