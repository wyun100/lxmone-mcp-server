// src/client.ts
import { createHash } from "crypto";
import { readFile, writeFile, mkdir } from "fs/promises";
import path from "path";

// src/ssrf.ts
import dns from "dns/promises";
import http from "http";
import https from "https";
import net from "net";
var PRIVATE_OR_LOOPBACK_ERROR = "Private or loopback URLs are not permitted on the remote MCP server. Pass a public HTTPS URL.";
var URL_CREDENTIALS_ERROR = "Credentials in URLs are not permitted on the remote MCP server. Pass a public HTTPS URL.";
var FETCH_IMAGE_GENERIC_ERROR = "Failed to fetch public source image URL.";
var UnsafePublicUrlError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "UnsafePublicUrlError";
  }
};
function createBlockedIpv4List() {
  const list = new net.BlockList();
  list.addSubnet("0.0.0.0", 8, "ipv4");
  list.addSubnet("10.0.0.0", 8, "ipv4");
  list.addSubnet("100.64.0.0", 10, "ipv4");
  list.addSubnet("127.0.0.0", 8, "ipv4");
  list.addSubnet("169.254.0.0", 16, "ipv4");
  list.addSubnet("172.16.0.0", 12, "ipv4");
  list.addSubnet("192.0.0.0", 24, "ipv4");
  list.addSubnet("192.0.2.0", 24, "ipv4");
  list.addSubnet("192.88.99.0", 24, "ipv4");
  list.addSubnet("192.168.0.0", 16, "ipv4");
  list.addSubnet("198.18.0.0", 15, "ipv4");
  list.addSubnet("198.51.100.0", 24, "ipv4");
  list.addSubnet("203.0.113.0", 24, "ipv4");
  list.addSubnet("224.0.0.0", 4, "ipv4");
  list.addSubnet("240.0.0.0", 4, "ipv4");
  return list;
}
function createBlockedIpv6List() {
  const list = new net.BlockList();
  list.addSubnet("::", 96, "ipv6");
  list.addSubnet("::ffff:0:0", 96, "ipv6");
  list.addSubnet("::ffff:0:0:0", 96, "ipv6");
  list.addSubnet("64:ff9b::", 96, "ipv6");
  list.addSubnet("64:ff9b:1::", 48, "ipv6");
  list.addSubnet("100::", 64, "ipv6");
  list.addSubnet("2001::", 32, "ipv6");
  list.addSubnet("2001:2::", 48, "ipv6");
  list.addSubnet("2001:10::", 28, "ipv6");
  list.addSubnet("2001:20::", 28, "ipv6");
  list.addSubnet("2001:db8::", 32, "ipv6");
  list.addSubnet("2002::", 16, "ipv6");
  list.addSubnet("fc00::", 7, "ipv6");
  list.addSubnet("fe80::", 10, "ipv6");
  list.addSubnet("fec0::", 10, "ipv6");
  list.addSubnet("ff00::", 8, "ipv6");
  return list;
}
var BLOCKED_IPV4_LIST = createBlockedIpv4List();
var BLOCKED_IPV6_LIST = createBlockedIpv6List();
function isBlockedIp(rawIp) {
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
function normalizeHostname(rawHostname) {
  const stripped = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!stripped || stripped.includes("%")) {
    throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
  }
  const host = stripped.replace(/\.+$/, "");
  if (!host) {
    throw new UnsafePublicUrlError(PRIVATE_OR_LOOPBACK_ERROR);
  }
  return host;
}
function isBlockedHostname(host) {
  return host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa") || host === "metadata" || host === "metadata.google.internal";
}
function assertSafePublicUrl(rawUrl) {
  let parsed;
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
async function defaultLookupAll(host) {
  const results = await dns.lookup(host, { all: true, verbatim: true });
  return results.filter((r) => r.family === 4 || r.family === 6).map((r) => ({ address: r.address, family: r.family }));
}
async function resolveAndValidatePublicHost(rawUrl, lookupFn = defaultLookupAll) {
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
  let records;
  try {
    records = await lookupFn(host);
  } catch {
    throw new Error(FETCH_IMAGE_GENERIC_ERROR);
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(FETCH_IMAGE_GENERIC_ERROR);
  }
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
    family: preferred.family
  };
}
async function assertSafePublicUrlAsync(rawUrl, lookupFn = defaultLookupAll) {
  const resolved = await resolveAndValidatePublicHost(rawUrl, lookupFn);
  return resolved.url.toString();
}
function isDisallowedImageContentType(contentType) {
  const normalized = contentType.split(";")[0].trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith("image/")) return false;
  if (normalized === "application/octet-stream" || normalized === "binary/octet-stream") return false;
  return normalized.startsWith("text/") || normalized === "application/json" || normalized === "application/xml" || normalized === "application/xhtml+xml" || normalized.endsWith("+json") || normalized.endsWith("+xml");
}
function requestSingleHop(resolved, timeoutMs, maxBytes) {
  return new Promise((resolve, reject) => {
    const isHttps = resolved.url.protocol === "https:";
    const transport = isHttps ? https : http;
    const port = resolved.url.port ? Number(resolved.url.port) : isHttps ? 443 : 80;
    const pathAndQuery = `${resolved.url.pathname || "/"}${resolved.url.search || ""}`;
    const isLiteralIp = net.isIP(resolved.host) !== 0;
    let settled = false;
    let timer;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (err) reject(err);
      else resolve(value);
    };
    const pinnedLookup = (_hostname, options, callback) => {
      const cb = typeof options === "function" ? options : callback;
      const wantsAll = typeof options === "object" && options !== null && options.all === true;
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
          "User-Agent": "lxmone-mcp-server/0.3.1",
          Accept: "image/*,*/*;q=0.8"
        },
        servername: isHttps && !isLiteralIp ? resolved.host : void 0,
        lookup: pinnedLookup
      },
      (res) => {
        const status = res.statusCode || 0;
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
        const chunks = [];
        let total = 0;
        res.on("data", (chunk) => {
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
async function safeFetchPublicImage(rawUrl, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 3e4;
  const maxBytes = opts.maxBytes ?? 30 * 1024 * 1024;
  const maxRedirects = opts.maxRedirects ?? 3;
  const lookupFn = opts.lookupFn ?? defaultLookupAll;
  const deadline = Date.now() + timeoutMs;
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error(FETCH_IMAGE_GENERIC_ERROR);
    }
    let resolved;
    if (opts.allowPrivateTargetForUnitTest && hop === 0) {
      const parsed = new URL(currentUrl.trim());
      const host = normalizeHostname(parsed.hostname);
      const fam = net.isIP(host);
      resolved = {
        url: parsed,
        host,
        address: fam ? host : "127.0.0.1",
        family: fam === 6 ? 6 : 4
      };
    } else {
      resolved = await resolveAndValidatePublicHost(currentUrl, lookupFn);
    }
    const result = await requestSingleHop(resolved, remainingMs, maxBytes);
    if (result.redirectLocation !== void 0) {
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

// src/client.ts
var DEFAULT_BASE_URL = "https://lxmone.xyz/v1";
var CATALOG_CACHE_TTL_MS = 6e4;
var REMOTE_API_KEY_CACHE_TTL_MS = 6e4;
var REMOTE_API_KEY_CACHE_MAX_ENTRIES = 500;
var remoteApiKeyValidCache = /* @__PURE__ */ new Map();
async function verifyRemoteApiKey(baseUrl, apiKey) {
  const trimmed = (apiKey || "").trim();
  if (!trimmed) {
    throw new Error("Request failed (HTTP 401): API key is required");
  }
  const cacheKey = createHash("sha256").update(`${baseUrl}\0${trimmed}`).digest("hex");
  const now = Date.now();
  const cachedUntil = remoteApiKeyValidCache.get(cacheKey);
  if (cachedUntil && cachedUntil > now) {
    return;
  }
  const resp = await fetch(`${baseUrl}/models`, {
    method: "GET",
    headers: { Authorization: `Bearer ${trimmed}` },
    signal: AbortSignal.timeout(1e4)
  });
  if (!resp.ok) {
    const errText = (await resp.text()).slice(0, 300);
    throw new Error(`Image request failed (HTTP ${resp.status}): ${errText}`);
  }
  if (remoteApiKeyValidCache.size >= REMOTE_API_KEY_CACHE_MAX_ENTRIES) {
    const oldestKey = remoteApiKeyValidCache.keys().next().value;
    if (oldestKey) remoteApiKeyValidCache.delete(oldestKey);
  }
  remoteApiKeyValidCache.set(cacheKey, now + REMOTE_API_KEY_CACHE_TTL_MS);
}
var NATIVE_ASSETS_MODELS = /* @__PURE__ */ new Set([
  "seedance2.5-480",
  "seedance2.5-480s",
  "seedance2.5-720",
  "seedance2.5-720s",
  "seedance2.5-720c"
]);
var GROK_VIDEO_MODELS = /* @__PURE__ */ new Set([
  "grok-imagine-video-1.5-fast",
  "grok-imagine-video-1.5-lite",
  "grok-imagine-video-1.5\uFF08\u6309\u6B21\uFF09"
]);
var MEGABY_MODELS = /* @__PURE__ */ new Set(["seedance2.5d"]);
var URL_ONLY_SEEDANCE_MODELS = /* @__PURE__ */ new Set([
  "sd2.0-fast",
  "seedance2.0-fast",
  "seedance2.0-933"
]);
var URL_ONLY_REFERENCE_MODELS = /* @__PURE__ */ new Set([
  "kling-4.0-flash",
  "kling-4.5-preview",
  "kling-video-v4",
  "pixverse-v7",
  "happywan",
  "happywan-prime",
  "happywan-prime-fixed",
  "muse2-video",
  "muse2-video-c",
  "wan3.0-fixed",
  "wan3-720",
  "seedance-2.6-flash-t",
  "seedance2.5-1",
  "seedance2.5-w",
  "seedance2.5v",
  "seedance2.5-480p-w",
  "seedance2.5-720p-w",
  "seedance2.5-1080p-w",
  "seedance2.5d",
  "sd2.0-fast",
  "seedance2.0-fast",
  "seedance2.0-933"
]);
var H3_TIER_MODELS = /* @__PURE__ */ new Set([
  "minimax-h3-8s",
  "minimax-h3-15s",
  "minimax-h3-20s",
  "minimax-h3-30s"
]);
var FALLBACK_MODELS = [
  {
    name: "seedance-2.6",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.6 per-second value line (5-30s, 720p $0.0552/s / 1080p $0.0993/s / 4K $0.1214/s, up to 30 images / 10 videos / 10 audios, total <=50, native audio)",
    capabilities: {
      resolutions: ["720p", "1080p", "4K"],
      min_seconds: 5,
      max_seconds: 30,
      audio_output: true,
      reference_images: true,
      reference_videos: true,
      reference_audios: true
    }
  },
  {
    name: "seedance-2.6-flash",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.6 Flash fast per-second line (4-30s, 480p $0.0398/s / 720p $0.0486/s / 1080p $0.0993/s, up to 10 images / 5 videos / 5 audios, total <=20)",
    capabilities: {
      resolutions: ["480p", "720p", "1080p"],
      min_seconds: 4,
      max_seconds: 30,
      audio_output: false,
      reference_images: true,
      reference_videos: true,
      reference_audios: true
    }
  },
  {
    name: "seedance-2.6-flash-t",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.6 Flash flat-rate line ($0.7721/req, 4-30s, 480p/720p, up to 10 public HTTPS images + 5 audios; no ref video or F/L frames)",
    capabilities: {
      resolutions: ["480p", "720p"],
      min_seconds: 4,
      max_seconds: 30,
      audio_output: false,
      reference_images: true,
      reference_videos: false,
      reference_audios: true
    }
  },
  {
    name: "seedance-2.6-g",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.6 official-relay line (4-30s, 720p/1080p/4K from $0.0993/s, first/last frames, video extend/edit, up to 50 multimodal assets)",
    capabilities: {
      resolutions: ["720p", "1080p", "4K"],
      min_seconds: 4,
      max_seconds: 30,
      audio_output: false,
      reference_images: true,
      reference_videos: true,
      reference_audios: true
    }
  },
  {
    name: "seedance-2.6-t",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.6 flat-rate 720p line ($1.4339/req, 4-30s, first/last frames, up to 50 multimodal assets, native audio)",
    capabilities: {
      resolutions: ["720p"],
      min_seconds: 4,
      max_seconds: 30,
      audio_output: true,
      reference_images: true,
      reference_videos: true,
      reference_audios: true
    }
  },
  {
    name: "seedance2.5-720s",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.5 720p multimodal reference video (base64 & URL assets)",
    capabilities: { resolutions: ["720p"], min_seconds: 5, max_seconds: 30, audio_output: true, reference_images: true }
  },
  {
    name: "seedance2.5-480s",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.5 480p fast preview reference video",
    capabilities: { resolutions: ["480p"], min_seconds: 5, max_seconds: 30, audio_output: true, reference_images: true }
  },
  {
    name: "wan3.0-video",
    purpose: "video",
    family: "wan",
    protocol_id: "async-video-videos",
    available: true,
    description: "Alibaba Wan 3.0 multimodal video generation",
    capabilities: { resolutions: ["480p", "720p", "1080p"], min_seconds: 4, max_seconds: 30, reference_images: true }
  },
  {
    name: "minimax-h3-8s",
    purpose: "video",
    family: "minimax-h3",
    protocol_id: "async-video-videos",
    available: true,
    description: "MiniMax H3 native audio-video (2-8s, first/last frame)",
    capabilities: { resolutions: ["480p", "720p", "1080p", "2K"], min_seconds: 2, max_seconds: 8, reference_images: true }
  },
  {
    name: "minimax-h3-15s",
    purpose: "video",
    family: "minimax-h3",
    protocol_id: "async-video-videos",
    available: true,
    description: "MiniMax H3 native audio-video (2-15s, 720p)",
    capabilities: { resolutions: ["720p"], min_seconds: 2, max_seconds: 15, reference_images: true }
  },
  {
    name: "minimax-h3-30s",
    purpose: "video",
    family: "minimax-h3",
    protocol_id: "async-video-videos",
    available: true,
    description: "MiniMax H3 30s two-segment native audio-video (720p)",
    capabilities: { resolutions: ["720p"], fixed_seconds: [30], reference_images: true }
  },
  {
    name: "gpt-image-2.6",
    purpose: "image",
    family: "gpt-image",
    protocol_id: "openai-images",
    available: true,
    description: "GPT Image 2.6 text-to-image & multi-image editing (1K/2K/4K)",
    capabilities: { reference_images: true }
  },
  {
    name: "gpt-image-2.6-flare",
    purpose: "image",
    family: "gpt-image",
    protocol_id: "openai-images",
    available: true,
    description: "GPT Image 2.6 Flare fast OpenAI-compatible image generation & editing",
    capabilities: { reference_images: true }
  },
  {
    name: "seedream-5.5",
    purpose: "image",
    family: "seedream",
    protocol_id: "openai-images",
    available: true,
    description: "Seedream 5.5 image generation & up to 9-image reference fusion",
    capabilities: { reference_images: true }
  },
  {
    name: "nano-banana-3",
    purpose: "image",
    family: "nano-banana",
    protocol_id: "openai-images",
    available: true,
    description: "Nano Banana 3 1K/2K/4K image generation & editing",
    capabilities: { reference_images: true }
  },
  {
    name: "seedance2.5h",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.5 High-Definition (480p/720p/1080p/4K, 4-30s, multi-reference)",
    capabilities: { resolutions: ["480p", "720p", "1080p", "4K"], min_seconds: 4, max_seconds: 30, audio_output: true, reference_images: true }
  },
  {
    name: "seedance-2.5-flash",
    purpose: "video",
    family: "seedance",
    protocol_id: "async-video-videos",
    available: true,
    description: "Seedance 2.5 Flash fast multimodal video generation",
    capabilities: { resolutions: ["480p", "720p", "1080p"], min_seconds: 4, max_seconds: 15, audio_output: true, reference_images: true }
  },
  {
    name: "gemini-omni-1.2-flash",
    purpose: "video",
    family: "omni-flash",
    protocol_id: "async-video-videos",
    available: true,
    description: "Google Gemini Omni 1.2 Flash (360p/720p/1080p/4K, 3-15s, native audio)",
    capabilities: { resolutions: ["360p", "720p", "1080p", "4K"], min_seconds: 3, max_seconds: 15, audio_output: true, reference_images: true }
  },
  {
    name: "grok-imagine-video-1.5",
    purpose: "video",
    family: "grok-video",
    protocol_id: "async-video-videos",
    available: true,
    description: "xAI Grok Imagine 1.5 Protocol A (480p/720p/1080p, 1-15s; 1080p T2V or first frame only)",
    capabilities: { resolutions: ["480p", "720p", "1080p"], min_seconds: 1, max_seconds: 15, reference_images: true }
  },
  {
    name: "happywan",
    purpose: "video",
    family: "wan",
    protocol_id: "async-video-videos",
    available: true,
    description: "Happy Wan per-second video (480p/720p/1080p, 4-45s, up to 70 URL references)",
    capabilities: { resolutions: ["480p", "720p", "1080p"], min_seconds: 4, max_seconds: 45, reference_images: true, reference_videos: true, reference_audios: true }
  },
  {
    name: "happywan-prime-fixed",
    purpose: "video",
    family: "wan",
    protocol_id: "async-video-videos",
    available: true,
    description: "Happy Wan Prime flat-rate video (480p/720p/1080p, 4-45s, URL references)",
    capabilities: { resolutions: ["480p", "720p", "1080p"], min_seconds: 4, max_seconds: 45, reference_images: true, reference_videos: true, reference_audios: true }
  },
  {
    name: "kling-4.5-preview",
    purpose: "video",
    family: "kling",
    protocol_id: "async-video-videos",
    available: true,
    description: "Kling 4.5 Preview per-second video (480p/1080p, 10-45s, up to 2 public HTTPS first/last frames)",
    capabilities: { resolutions: ["480p", "1080p"], min_seconds: 10, max_seconds: 45, reference_images: true }
  },
  {
    name: "kling-4.0-flash",
    purpose: "video",
    family: "kling",
    protocol_id: "async-video-videos",
    available: true,
    description: "Kling 4.0 Flash fast video generation (URL references)",
    capabilities: { resolutions: ["720p", "1080p"], min_seconds: 5, max_seconds: 15, reference_images: true }
  },
  {
    name: "pixverse-v7",
    purpose: "video",
    family: "pixverse",
    protocol_id: "async-video-videos",
    available: true,
    description: "PixVerse V7 video (480p/720p/1080p/2K, 4-60s, URL references, native audio)",
    capabilities: { resolutions: ["480p", "720p", "1080p", "2K"], min_seconds: 4, max_seconds: 60, reference_images: true, reference_videos: true, reference_audios: true, audio_output: true }
  },
  {
    name: "muse2-video",
    purpose: "video",
    family: "meta",
    protocol_id: "async-video-videos",
    available: true,
    description: "Meta Muse 2 per-second video (720p, 5-30s, URL references)",
    capabilities: { resolutions: ["720p"], min_seconds: 5, max_seconds: 30, reference_images: true, reference_videos: true, reference_audios: true, audio_output: true }
  },
  {
    name: "muse2-video-c",
    purpose: "video",
    family: "meta",
    protocol_id: "async-video-videos",
    available: true,
    description: "Meta Muse 2 flat-rate video (720p, 5-20s, URL references)",
    capabilities: { resolutions: ["720p"], min_seconds: 5, max_seconds: 20, reference_images: true, reference_videos: true, reference_audios: true, audio_output: true }
  },
  {
    name: "wan3.0-fixed",
    purpose: "video",
    family: "wan",
    protocol_id: "async-video-videos",
    available: true,
    description: "Wan 3.0 flat-rate video (720p/1080p, 5-30s, URL references)",
    capabilities: { resolutions: ["720p", "1080p"], min_seconds: 5, max_seconds: 30, reference_images: true, reference_videos: true, reference_audios: true, audio_output: true }
  },
  {
    name: "seed-audio-1.5",
    purpose: "audio",
    family: "seed-audio",
    protocol_id: "async-audio-generations",
    available: true,
    description: "ByteDance Seed Audio 1.5 async speech & dubbing",
    capabilities: { reference_images: true, reference_videos: true, reference_audios: true, audio_output: true }
  },
  {
    name: "seed-tts-3.0",
    purpose: "audio",
    family: "seed-audio",
    protocol_id: "async-audio-generations",
    available: true,
    description: "ByteDance Seed TTS 3.0 async text-to-speech (MP3)",
    capabilities: { audio_output: true }
  },
  {
    name: "gemini-3.8-flash-tts",
    purpose: "audio",
    family: "gemini-tts",
    protocol_id: "gemini-native-tts",
    available: true,
    description: "Google Gemini 3.8 Flash TTS (raw PCM audio/l16, 24kHz)",
    capabilities: { audio_output: true }
  },
  {
    name: "minimax-music-3",
    purpose: "audio",
    family: "music",
    protocol_id: "openai-chat-music",
    available: true,
    description: "MiniMax Music 3 synchronous AI music (600s timeout, no retry)",
    capabilities: { audio_output: true }
  },
  {
    name: "suno-v5.5",
    purpose: "audio",
    family: "music",
    protocol_id: "openai-chat-music",
    available: true,
    description: "Suno v5.5 synchronous AI music (600s timeout, no retry)",
    capabilities: { audio_output: true }
  },
  {
    name: "gemini-4-carbon-high",
    purpose: "language",
    family: "gemini",
    protocol_id: "openai-chat",
    available: true,
    description: "Google Gemini 4 Carbon High flagship LLM"
  },
  {
    name: "gemini-4-hydrogen-high",
    purpose: "language",
    family: "gemini",
    protocol_id: "openai-chat",
    available: true,
    description: "Google Gemini 4 Hydrogen High fast LLM"
  },
  {
    name: "gemini-4-neon-high",
    purpose: "language",
    family: "gemini",
    protocol_id: "openai-chat",
    available: true,
    description: "Google Gemini 4 Neon High reasoning LLM"
  }
];
var catalogCache = /* @__PURE__ */ new Map();
var pricingCache = /* @__PURE__ */ new Map();
function roundUsd(value) {
  return Math.round(value * 1e4) / 1e4;
}
function pricingUrlFromBase(baseUrl) {
  try {
    const parsed = new URL(normalizeBaseUrl(baseUrl));
    return `${parsed.origin}/api/v1/model-plaza`;
  } catch {
    return "https://lxmone.xyz/api/v1/model-plaza";
  }
}
async function fetchModelPricing(baseUrl, forceRefresh = false) {
  const url = pricingUrlFromBase(baseUrl);
  const now = Date.now();
  const cached = pricingCache.get(url);
  if (!forceRefresh && cached && now - cached.ts < CATALOG_CACHE_TTL_MS) {
    return cached.models;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8e3);
  try {
    const resp = await fetch(url, {
      headers: { Accept: "application/json", "Accept-Language": "en-US,en;q=0.9" },
      signal: controller.signal
    });
    if (!resp.ok) {
      throw new Error(`Model pricing endpoint returned HTTP ${resp.status}`);
    }
    const body = await resp.json();
    const data = body && typeof body.data === "object" && body.data !== null ? body.data : body;
    const rateScale = typeof data.international_rate_multiplier === "number" && data.international_rate_multiplier > 0 ? data.international_rate_multiplier : 1.5;
    const groups = Array.isArray(data.groups) ? data.groups : [];
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const grp of groups) {
      const models = Array.isArray(grp.models) ? grp.models : [];
      for (const m of models) {
        const name = typeof m.name === "string" ? m.name.trim() : "";
        if (!name || seen.has(name)) continue;
        seen.add(name);
        const vendor = typeof m.vendor === "string" ? m.vendor : "";
        const purposes = Array.isArray(m.purposes) ? m.purposes.filter((p) => typeof p === "string") : [];
        const descEn = typeof m.description_en === "string" ? m.description_en.trim() : "";
        const rawDesc = typeof m.description === "string" ? m.description.trim() : "";
        const safeDesc = descEn || (!/[¥￥\u4e00-\u9fff]/.test(rawDesc) ? rawDesc : "");
        const pricingObj = m.pricing && typeof m.pricing === "object" ? m.pricing : {};
        const billingMode = typeof pricingObj.billing_mode === "string" ? pricingObj.billing_mode : "unknown";
        const videoTiers = Array.isArray(m.video_price_tiers) ? m.video_price_tiers : [];
        const intervals = Array.isArray(pricingObj.intervals) ? pricingObj.intervals : [];
        let usdPricing = null;
        if (billingMode === "video" && videoTiers.length > 0) {
          const tiers = videoTiers.filter((t) => typeof t.resolution === "string" && typeof t.price === "number" && t.price > 0).map((t) => ({ resolution: String(t.resolution), usd: roundUsd(Number(t.price) * rateScale) }));
          if (tiers.length > 0) {
            usdPricing = { unit: "per_second", tiers };
          }
        }
        if (!usdPricing && intervals.length > 0) {
          const pricedIntervals = intervals.filter((i) => typeof i.per_request_price === "number" && Number(i.per_request_price) > 0).map((i) => ({
            tier: typeof i.tier_label === "string" && i.tier_label ? i.tier_label : "default",
            usd: roundUsd(Number(i.per_request_price) * rateScale)
          }));
          if (pricedIntervals.length > 0) {
            usdPricing = {
              unit: billingMode === "image" ? "per_image" : "per_request",
              tiers: pricedIntervals
            };
          }
        }
        if (!usdPricing && typeof pricingObj.per_request_price === "number" && pricingObj.per_request_price > 0) {
          usdPricing = {
            unit: billingMode === "image" ? "per_image" : "per_request",
            usd: roundUsd(Number(pricingObj.per_request_price) * rateScale)
          };
        }
        if (!usdPricing && (typeof pricingObj.input_price === "number" || typeof pricingObj.output_price === "number")) {
          usdPricing = {
            unit: "per_1m_tokens",
            input_usd: typeof pricingObj.input_price === "number" ? roundUsd(Number(pricingObj.input_price) * 1e6 * rateScale) : void 0,
            output_usd: typeof pricingObj.output_price === "number" ? roundUsd(Number(pricingObj.output_price) * 1e6 * rateScale) : void 0
          };
        }
        if (usdPricing) {
          out.push({
            name,
            vendor,
            purposes,
            billing_mode: billingMode,
            description: safeDesc,
            usd_pricing: usdPricing
          });
        }
      }
    }
    pricingCache.set(url, { ts: now, models: out });
    return out;
  } finally {
    clearTimeout(timer);
  }
}
function normalizeBaseUrl(baseUrl) {
  const raw = (baseUrl || process.env.LXMONE_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  return raw || DEFAULT_BASE_URL;
}
function catalogUrlFromBase(baseUrl) {
  try {
    const parsed = new URL(normalizeBaseUrl(baseUrl));
    return `${parsed.origin}/api/v1/docs/model-catalog`;
  } catch {
    return "https://lxmone.xyz/api/v1/docs/model-catalog";
  }
}
function resolveApiKey(explicitKey, allowEnvFallback = true) {
  const key = (explicitKey || (allowEnvFallback ? process.env.LXMONE_API_KEY : "") || "").trim();
  if (!key) {
    if (!allowEnvFallback) {
      throw new Error(
        "API key required. Pass your lxmone.xyz API key via HTTP header 'Authorization: Bearer sk-...' (or 'X-API-Key: sk-...'). Get a pay-as-you-go API key at https://lxmone.xyz/register (Home: https://lxmone.xyz/ | Docs: https://lxmone.xyz/docs/)."
      );
    }
    throw new Error(
      "Missing LXMONE_API_KEY. Set the LXMONE_API_KEY environment variable in your MCP client config. Sign up & get a key at https://lxmone.xyz/register (Docs: https://lxmone.xyz/docs/ | \u8BF7\u524D\u5F80\u4E07\u6709\u5F15\u529B API https://lxmone.xyz/register \u6CE8\u518C\u83B7\u53D6 API Key \u5E76\u914D\u7F6E\u73AF\u5883\u53D8\u91CF LXMONE_API_KEY)"
    );
  }
  return key;
}
async function fetchModelCatalog(baseUrl, forceRefresh = false) {
  const url = catalogUrlFromBase(baseUrl);
  const now = Date.now();
  const cached = catalogCache.get(url);
  if (!forceRefresh && cached && now - cached.ts < CATALOG_CACHE_TTL_MS) {
    return cached.models;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8e3);
    const resp = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (resp.ok) {
      const body = await resp.json();
      const dataObj = body && typeof body.data === "object" && body.data !== null ? body.data : body;
      const rawModels = Array.isArray(dataObj?.models) ? dataObj.models : [];
      const available = rawModels.filter((m) => m && typeof m.name === "string" && m.available === true);
      if (available.length > 0) {
        catalogCache.set(url, { ts: now, models: available });
        return available;
      }
    }
  } catch {
  }
  catalogCache.set(url, { ts: now, models: FALLBACK_MODELS });
  return FALLBACK_MODELS;
}
async function findCatalogEntry(modelName, baseUrl) {
  const target = modelName.trim().toLowerCase();
  const models = await fetchModelCatalog(baseUrl);
  const hit = models.find((m) => m.name.trim().toLowerCase() === target);
  return hit || { name: modelName, purpose: "video", protocol_id: "async-video-videos", capabilities: {} };
}
function guessImageMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}
function isRemoteUrl(input) {
  return /^https?:\/\//i.test(input.trim());
}
function isDataUrl(input) {
  return /^data:/i.test(input.trim());
}
async function resolveImageInput(input, allowLocalFiles = true) {
  const trimmed = input.trim();
  if (isRemoteUrl(trimmed)) {
    const safeUrl = allowLocalFiles ? trimmed : assertSafePublicUrl(trimmed);
    return { kind: "url", value: safeUrl, mime: "image/jpeg" };
  }
  if (isDataUrl(trimmed)) {
    const match = trimmed.match(/^data:([^;]+);base64,(.+)$/i);
    if (match) {
      return { kind: "b64", value: match[2], mime: match[1] };
    }
  }
  if (!allowLocalFiles) {
    throw new Error(
      "Local file paths are not supported on the remote MCP server. Pass a public HTTPS image URL or a base64 data URI instead."
    );
  }
  const buf = await readFile(trimmed);
  return { kind: "b64", value: buf.toString("base64"), mime: guessImageMime(trimmed) };
}
function aspectToGrokSize(aspectRatio) {
  const map = {
    "16:9": "1280x720",
    "9:16": "720x1280",
    "1:1": "720x720",
    "4:3": "960x720",
    "3:4": "720x960"
  };
  return map[aspectRatio] || "1280x720";
}
function ensureSeedancePromptTags(prompt, imageCount, videoCount, audioCount) {
  const text = (prompt || "").trim();
  const missing = [];
  for (let i = 1; i <= imageCount; i++) {
    if (!new RegExp(`@(image|\u56FE)\\s*${i}(?!\\d)`, "i").test(text)) {
      missing.push(`@image${i}`);
    }
  }
  for (let i = 1; i <= videoCount; i++) {
    if (!new RegExp(`@(video|\u89C6\u9891)\\s*${i}(?!\\d)`, "i").test(text)) {
      missing.push(`@video${i}`);
    }
  }
  for (let i = 1; i <= audioCount; i++) {
    if (!new RegExp(`@(audio|\u97F3\u9891)\\s*${i}(?!\\d)`, "i").test(text)) {
      missing.push(`@audio${i}`);
    }
  }
  if (missing.length === 0) return text;
  const prefix = `\u4EE5 ${missing.join("\u3001")} \u4E3A\u53C2\u8003\uFF0C`;
  return text ? `${prefix}${text}` : `${prefix}\u4FDD\u6301\u4E3B\u4F53\u5916\u89C2\u4E00\u81F4\u5E76\u81EA\u7136\u8FD0\u52A8`;
}
async function buildVideoRequest(opts) {
  const name = opts.model.trim();
  const lower = name.toLowerCase();
  const allowLocalFiles = opts.allowLocalFiles !== false;
  const entry = await findCatalogEntry(name, opts.baseUrl);
  const protocolId = entry.protocol_id || "async-video-videos";
  const caps = entry.capabilities || {};
  const duration = Math.max(1, Math.min(60, Math.round(opts.duration ?? 8)));
  const aspectRatio = opts.aspectRatio || "16:9";
  const resolution = opts.resolution || "720p";
  const resolvedImages = await Promise.all(
    (opts.referenceImages || []).filter(Boolean).map((item) => resolveImageInput(item, allowLocalFiles))
  );
  const imgB64 = resolvedImages.filter((x) => x.kind === "b64");
  const imgUrls = resolvedImages.filter((x) => x.kind === "url").map((x) => x.value);
  const vidUrls = (opts.referenceVideos || []).filter(Boolean).map((u) => allowLocalFiles ? u : assertSafePublicUrl(u));
  const audUrls = (opts.referenceAudios || []).filter(Boolean).map((u) => allowLocalFiles ? u : assertSafePublicUrl(u));
  if (NATIVE_ASSETS_MODELS.has(lower)) {
    const assets = [];
    for (const item of imgB64) {
      assets.push({ category: "image", data_base64: item.value });
    }
    for (const u of imgUrls) {
      assets.push({ category: "image", url: u });
    }
    for (const u of vidUrls) {
      assets.push({ category: "video", url: u });
    }
    for (const u of audUrls) {
      assets.push({ category: "audio", url: u });
    }
    if (imgB64.length + imgUrls.length + vidUrls.length === 0) {
      throw new Error(
        `Model '${name}' requires at least 1 reference image or video. Pass reference_images (local path or HTTPS URL) or switch to 'wan3.0-video' / 'minimax-h3-8s' for pure text-to-video.`
      );
    }
    const finalPrompt = ensureSeedancePromptTags(
      opts.prompt,
      imgB64.length + imgUrls.length,
      vidUrls.length,
      audUrls.length
    );
    return {
      endpoint: "/videos",
      payload: {
        model: name,
        prompt: finalPrompt,
        duration,
        size: aspectRatio,
        assets
      }
    };
  }
  if (GROK_VIDEO_MODELS.has(lower)) {
    if (imgB64.length > 0 && imgUrls.length === 0) {
      throw new Error(`Model '${name}' requires public HTTPS reference image URLs (no local files/base64).`);
    }
    const payload2 = {
      model: name,
      prompt: opts.prompt,
      seconds: Math.max(4, Math.min(15, duration)),
      size: aspectToGrokSize(aspectRatio),
      aspect_ratio: aspectRatio
    };
    if (imgUrls.length > 0) {
      const role = lower === "grok-imagine-video-1.5-lite" ? "first_frame" : "reference_image";
      payload2.reference_images = imgUrls.slice(0, 7).map((url) => ({ url, role }));
    }
    return { endpoint: "/videos/generations", payload: payload2 };
  }
  if (MEGABY_MODELS.has(lower)) {
    if (imgB64.length > 0 && imgUrls.length === 0) {
      throw new Error(`Model '${name}' only accepts public HTTPS URLs (no local files/base64).`);
    }
    const payload2 = {
      model: name,
      prompt: opts.prompt,
      duration,
      resolution,
      ratio: aspectRatio
    };
    if (imgUrls.length > 0) payload2.referenceImages = imgUrls;
    if (vidUrls.length > 0) payload2.referenceVideos = vidUrls;
    if (audUrls.length > 0) payload2.referenceAudios = audUrls;
    return { endpoint: "/videos", payload: payload2 };
  }
  if (lower === "wan3-720" || URL_ONLY_SEEDANCE_MODELS.has(lower)) {
    if (imgB64.length > 0 && imgUrls.length === 0) {
      throw new Error(`Model '${name}' only accepts public HTTPS URLs (no local files/base64).`);
    }
    const isWan = lower === "wan3-720";
    const payload2 = {
      model: name,
      prompt: opts.prompt,
      seconds: isWan ? Math.max(15, duration) : duration
    };
    if (isWan) {
      payload2.aspect_ratio = aspectRatio;
    } else {
      payload2.ratio = aspectRatio;
      if (lower !== "seedance2.0-933") payload2.resolution = "720p";
    }
    if (imgUrls.length > 0) payload2[isWan ? "reference_image_urls" : "image_urls"] = imgUrls;
    if (vidUrls.length > 0) payload2[isWan ? "reference_video_urls" : "video_urls"] = vidUrls;
    if (audUrls.length > 0) payload2[isWan ? "reference_audio_urls" : "audio_urls"] = audUrls;
    return { endpoint: "/videos", payload: payload2 };
  }
  if (URL_ONLY_REFERENCE_MODELS.has(lower) && imgB64.length > 0 && imgUrls.length === 0) {
    throw new Error(
      `Model '${name}' only accepts public HTTPS URLs. Pass HTTPS URLs or use 'seedance2.5-720s' / 'wan3.0-video' / 'minimax-h3-8s' for local files.`
    );
  }
  const endpoint = protocolId === "async-video-generations" ? "/videos/generations" : "/videos";
  const useSeconds = H3_TIER_MODELS.has(lower) || [
    "seedance-2.6",
    "seedance-2.6-flash",
    "seedance-2.6-flash-t",
    "seedance-2.6-g",
    "seedance-2.6-t",
    "seedance2.5h",
    "seedance2.5v",
    "seedance2.5n",
    "omni-flash-720p",
    "happywan",
    "happywan-prime",
    "happywan-prime-fixed"
  ].includes(lower);
  const durationKey = useSeconds ? "seconds" : protocolId === "async-video-generations" ? "duration_seconds" : "duration";
  const payload = {
    model: name,
    prompt: opts.prompt,
    [durationKey]: duration,
    aspect_ratio: aspectRatio,
    resolution
  };
  const allImages = [
    ...imgB64.map((item) => `data:${item.mime};base64,${item.value}`),
    ...imgUrls
  ];
  if (lower === "minimax-h3-8s" && opts.lastFrameImage && allImages.length > 0) {
    const lf = await resolveImageInput(opts.lastFrameImage, allowLocalFiles);
    payload.first_frame = allImages[0];
    payload.last_frame = lf.kind === "url" ? lf.value : `data:${lf.mime};base64,${lf.value}`;
  } else if (allImages.length > 0) {
    payload.reference_images = allImages;
  }
  if (vidUrls.length > 0) payload.reference_videos = vidUrls;
  if (audUrls.length > 0) payload.reference_audios = audUrls;
  if (caps.audio_output === true) payload.generate_audio = true;
  return { endpoint, payload };
}
function extractTaskId(body) {
  for (const key of ["id", "task_id", "request_id"]) {
    const val = body[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  const data = body.data;
  if (data && typeof data === "object") {
    for (const key of ["id", "task_id", "request_id"]) {
      const val = data[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  throw new Error(`No task_id returned in response: ${JSON.stringify(body).slice(0, 400)}`);
}
function extractVideoUrl(taskData) {
  const meta = taskData.metadata || {};
  for (const candidate of [meta.direct_url, taskData.video_url, taskData.url]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}
async function queryVideoTask(taskId, baseUrl, apiKey) {
  const base = normalizeBaseUrl(baseUrl);
  const key = resolveApiKey(apiKey);
  const resp = await fetch(`${base}/videos/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(3e4)
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Query video task ${taskId} failed (HTTP ${resp.status}): ${text.slice(0, 400)}`);
  }
  return await resp.json();
}
async function downloadVideoToFile(taskId, outputPath, directUrl, baseUrl, apiKey) {
  const base = normalizeBaseUrl(baseUrl);
  const key = resolveApiKey(apiKey);
  let buf = null;
  if (directUrl && /^https?:\/\//i.test(directUrl) && !directUrl.endsWith("/content")) {
    try {
      const r = await fetch(directUrl);
      if (r.ok) {
        const ab = await r.arrayBuffer();
        if (ab.byteLength > 1024) buf = Buffer.from(ab);
      }
    } catch {
    }
  }
  if (!buf) {
    const resp = await fetch(`${base}/videos/${encodeURIComponent(taskId)}/content`, {
      headers: { Authorization: `Bearer ${key}` }
    });
    if (!resp.ok) {
      throw new Error(`Download video ${taskId} failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 400)}`);
    }
    buf = Buffer.from(await resp.arrayBuffer());
  }
  const resolved = path.resolve(outputPath);
  await mkdir(path.dirname(resolved), { recursive: true });
  await writeFile(resolved, buf);
  return resolved;
}
async function submitVideoTask(opts) {
  const base = normalizeBaseUrl(opts.baseUrl);
  const key = resolveApiKey(opts.apiKey);
  const allowLocalFiles = opts.allowLocalFiles !== false;
  const { endpoint, payload } = await buildVideoRequest(opts);
  if (!allowLocalFiles) {
    const remoteUrls = [
      ...opts.referenceImages || [],
      ...opts.referenceVideos || [],
      ...opts.referenceAudios || [],
      opts.lastFrameImage || ""
    ].map((u) => u.trim()).filter((u) => u && isRemoteUrl(u));
    if (remoteUrls.length > 0) {
      await verifyRemoteApiKey(base, key);
      for (const u of remoteUrls) {
        await assertSafePublicUrlAsync(u);
      }
    }
  }
  const resp = await fetch(`${base}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(9e4)
  });
  if (!resp.ok) {
    throw new Error(`Video submission failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 500)}`);
  }
  const created = await resp.json();
  const taskId = extractTaskId(created);
  if (!opts.wait) {
    return {
      task_id: taskId,
      status: created.status || "queued",
      model: opts.model,
      endpoint: `${base}${endpoint}`,
      note: "Task submitted. Call get_video_task with this task_id to check progress and retrieve the video URL. Do NOT re-submit blindly."
    };
  }
  const pollIntervalMs = Math.max(3, opts.pollIntervalSec ?? 10) * 1e3;
  const deadline = Date.now() + Math.max(30, opts.maxWaitSec ?? 900) * 1e3;
  while (true) {
    if (Date.now() > deadline) {
      return {
        task_id: taskId,
        status: "timeout",
        note: "Polling timed out before completion. Save task_id and call get_video_task later instead of re-submitting."
      };
    }
    const pollResp = await fetch(`${base}/videos/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${key}` }
    });
    if (pollResp.status === 429) {
      const retryAfter = Number(pollResp.headers.get("Retry-After") || "15");
      await new Promise((r) => setTimeout(r, Math.max(5, retryAfter) * 1e3));
      continue;
    }
    if (pollResp.status === 409) {
      await new Promise((r) => setTimeout(r, pollIntervalMs));
      continue;
    }
    if (!pollResp.ok) {
      throw new Error(`Poll video task ${taskId} failed (HTTP ${pollResp.status}): ${(await pollResp.text()).slice(0, 400)}`);
    }
    const taskData = await pollResp.json();
    const status = String(taskData.status || "").toLowerCase();
    if (status === "completed" || status === "succeeded") {
      const videoUrl = extractVideoUrl(taskData) || `${base}/videos/${taskId}/content`;
      let savedPath;
      if (opts.saveToPath && opts.allowLocalFiles !== false) {
        savedPath = await downloadVideoToFile(taskId, opts.saveToPath, videoUrl, base, key);
      }
      return {
        task_id: taskId,
        status: "completed",
        video_url: videoUrl,
        saved_path: savedPath,
        raw: taskData
      };
    }
    if (status === "failed" || status === "unverified") {
      return {
        task_id: taskId,
        status,
        raw: taskData
      };
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }
}
async function generateOrEditImage(opts) {
  const base = normalizeBaseUrl(opts.baseUrl);
  const key = resolveApiKey(opts.apiKey);
  const allowLocalFiles = opts.allowLocalFiles !== false;
  const sources = (opts.sourceImages || []).filter(Boolean).slice(0, 3);
  if (!allowLocalFiles) {
    for (const src of sources) {
      if (isRemoteUrl(src)) {
        assertSafePublicUrl(src);
      } else {
        throw new Error(
          "Local file paths are not supported on the remote MCP server. Pass a public HTTPS image URL instead."
        );
      }
    }
    if (sources.length > 0) {
      await verifyRemoteApiKey(base, key);
    }
  }
  const size = opts.size || "1024x1024";
  let resp;
  if (sources.length === 0) {
    resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: opts.model,
        prompt: opts.prompt,
        size,
        n: 1,
        response_format: "url"
      }),
      signal: AbortSignal.timeout(18e4)
    });
  } else {
    const allRemote = sources.every(isRemoteUrl);
    if (allRemote && opts.model.trim().toLowerCase() !== "gpt-image-2a") {
      if (!allowLocalFiles) {
        for (const src of sources) {
          await assertSafePublicUrlAsync(src);
        }
      }
      resp = await fetch(`${base}/images/edits`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: opts.model,
          prompt: opts.prompt,
          size,
          n: 1,
          images: sources
        }),
        signal: AbortSignal.timeout(18e4)
      });
    } else {
      const form = new FormData();
      form.append("model", opts.model);
      form.append("prompt", opts.prompt);
      form.append("size", size);
      form.append("n", "1");
      const fieldName = opts.model.trim().toLowerCase() === "gpt-image-2a" && sources.length === 1 ? "image" : "image[]";
      for (let i = 0; i < sources.length; i++) {
        const src = sources[i];
        let bytes;
        let mime = "image/png";
        if (isRemoteUrl(src)) {
          if (!allowLocalFiles) {
            const safeSrc = assertSafePublicUrl(src);
            const downloaded = await safeFetchPublicImage(safeSrc);
            bytes = downloaded.bytes;
            mime = downloaded.mime;
          } else {
            const dl = await fetch(src, { signal: AbortSignal.timeout(3e4) });
            if (!dl.ok) throw new Error(`Failed to fetch source image URL: ${src}`);
            bytes = new Uint8Array(await dl.arrayBuffer());
            mime = dl.headers.get("content-type") || "image/png";
          }
        } else {
          if (!allowLocalFiles) {
            throw new Error(
              "Local file paths are not supported on the remote MCP server. Pass a public HTTPS image URL instead."
            );
          }
          const buf = await readFile(src);
          bytes = Uint8Array.from(buf);
          mime = guessImageMime(src);
        }
        form.append(fieldName, new Blob([bytes], { type: mime }), `source_${i + 1}.png`);
      }
      resp = await fetch(`${base}/images/edits`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form,
        signal: AbortSignal.timeout(18e4)
      });
    }
  }
  if (!resp.ok) {
    throw new Error(`Image request failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 500)}`);
  }
  const body = await resp.json();
  const first = body.data?.[0];
  if (!first) {
    throw new Error(`Unexpected image response: ${JSON.stringify(body).slice(0, 400)}`);
  }
  let savedPath;
  if (opts.saveToPath && allowLocalFiles) {
    const resolved = path.resolve(opts.saveToPath);
    await mkdir(path.dirname(resolved), { recursive: true });
    if (first.b64_json) {
      await writeFile(resolved, Buffer.from(first.b64_json, "base64"));
      savedPath = resolved;
    } else if (first.url) {
      const dl = await fetch(first.url);
      if (dl.ok) {
        await writeFile(resolved, Buffer.from(await dl.arrayBuffer()));
        savedPath = resolved;
      }
    }
  }
  return {
    model: opts.model,
    size,
    image_url: first.url || "",
    has_base64: Boolean(first.b64_json),
    saved_path: savedPath
  };
}
function originFromBaseUrl(baseUrl) {
  try {
    return new URL(normalizeBaseUrl(baseUrl)).origin;
  } catch {
    return "https://lxmone.xyz";
  }
}
function pcmL16ToWav(pcm, sampleRate = 24e3, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
function buildAudioRequest(opts) {
  const model = opts.model.trim();
  const lower = model.toLowerCase();
  if (lower === "gemini-3.8-flash-tts") {
    const speechConfig = {};
    if (opts.voiceId?.trim()) {
      speechConfig.voiceConfig = { prebuiltVoiceConfig: { voiceName: opts.voiceId.trim() } };
    }
    const generationConfig = { responseModalities: ["AUDIO"] };
    if (Object.keys(speechConfig).length > 0) generationConfig.speechConfig = speechConfig;
    return {
      mode: "gemini_tts",
      path: "/v1beta/models/gemini-3.8-flash-tts:generateContent",
      payload: {
        contents: [{ parts: [{ text: opts.text }] }],
        generationConfig
      }
    };
  }
  const DEFAULT_SEED_VOICE_ID = "7595864320450236969";
  const payload = {
    model,
    prompt: opts.text
  };
  const voiceId = opts.voiceId?.trim();
  if (lower === "seed-tts-3.0") {
    payload.voice_id = voiceId || DEFAULT_SEED_VOICE_ID;
  } else if (lower === "seed-audio-1.5") {
    const hasRefs = Boolean(opts.referenceImages?.length || opts.referenceVideos?.length || opts.referenceAudios?.length);
    payload.scenario = hasRefs ? "omni-dubbing" : "text-reading";
    if (voiceId) {
      payload.voice_id = voiceId;
    } else if (!hasRefs) {
      payload.voice_id = DEFAULT_SEED_VOICE_ID;
    }
    if (opts.referenceImages?.length) payload.image_urls = opts.referenceImages;
    if (opts.referenceVideos?.length) payload.video_urls = opts.referenceVideos;
    if (opts.referenceAudios?.length) payload.audio_urls = opts.referenceAudios;
  } else if (voiceId) {
    payload.voice_id = voiceId;
  }
  return {
    mode: "async",
    path: "/audio/generations",
    payload
  };
}
function extractAudioUrl(taskData) {
  const meta = taskData.metadata || {};
  for (const candidate of [meta.direct_url, taskData.audio_url, taskData.url]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}
async function queryAudioTask(taskId, baseUrl, apiKey) {
  const base = normalizeBaseUrl(baseUrl);
  const key = resolveApiKey(apiKey);
  const resp = await fetch(`${base}/audio/tasks/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(3e4)
  });
  if (!resp.ok) {
    throw new Error(`Query audio task ${taskId} failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 400)}`);
  }
  return await resp.json();
}
async function downloadAudioToFile(taskId, outputPath, directUrl, baseUrl, apiKey) {
  const base = normalizeBaseUrl(baseUrl);
  const key = resolveApiKey(apiKey);
  let buf = null;
  if (directUrl && /^https?:\/\//i.test(directUrl) && !directUrl.endsWith("/content")) {
    try {
      const r = await fetch(directUrl);
      if (r.ok) {
        const ab = await r.arrayBuffer();
        if (ab.byteLength > 256) buf = Buffer.from(ab);
      }
    } catch {
    }
  }
  if (!buf) {
    const resp = await fetch(`${base}/audio/tasks/${encodeURIComponent(taskId)}/content`, {
      headers: { Authorization: `Bearer ${key}` }
    });
    if (!resp.ok) {
      throw new Error(`Download audio ${taskId} failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 400)}`);
    }
    buf = Buffer.from(await resp.arrayBuffer());
  }
  const resolved = path.resolve(outputPath);
  await mkdir(path.dirname(resolved), { recursive: true });
  await writeFile(resolved, buf);
  return resolved;
}
async function generateGeminiTts(opts) {
  const origin = originFromBaseUrl(opts.baseUrl);
  const key = resolveApiKey(opts.apiKey);
  const req = buildAudioRequest({ ...opts, model: "gemini-3.8-flash-tts" });
  const resp = await fetch(`${origin}${req.path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(req.payload),
    signal: AbortSignal.timeout(12e4)
  });
  if (!resp.ok) {
    throw new Error(`Gemini TTS failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 500)}`);
  }
  const body = await resp.json();
  const inline = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!inline?.data) {
    throw new Error(`Unexpected Gemini TTS response (missing inlineData): ${JSON.stringify(body).slice(0, 400)}`);
  }
  const pcm = Buffer.from(inline.data, "base64");
  const mime = inline.mimeType || "audio/l16;rate=24000";
  const rateMatch = mime.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24e3;
  let savedPath;
  if (opts.saveToPath && opts.allowLocalFiles !== false) {
    const resolved = path.resolve(opts.saveToPath);
    await mkdir(path.dirname(resolved), { recursive: true });
    const outBuf = resolved.toLowerCase().endsWith(".wav") ? pcmL16ToWav(pcm, sampleRate) : pcm;
    await writeFile(resolved, outBuf);
    savedPath = resolved;
  }
  return {
    model: "gemini-3.8-flash-tts",
    status: "completed",
    mime_type: mime,
    sample_rate: sampleRate,
    bytes: pcm.length,
    saved_path: savedPath
  };
}
async function submitAudioTask(opts) {
  const req = buildAudioRequest(opts);
  if (req.mode === "gemini_tts") {
    return generateGeminiTts(opts);
  }
  const base = normalizeBaseUrl(opts.baseUrl);
  const key = resolveApiKey(opts.apiKey);
  const allowLocalFiles = opts.allowLocalFiles !== false;
  if (!allowLocalFiles) {
    const remoteUrls = [
      ...opts.referenceImages || [],
      ...opts.referenceVideos || [],
      ...opts.referenceAudios || [],
      opts.callbackUrl || ""
    ].map((u) => u.trim()).filter(Boolean);
    for (const u of remoteUrls) {
      assertSafePublicUrl(u);
    }
    if (remoteUrls.length > 0) {
      await verifyRemoteApiKey(base, key);
      for (const u of remoteUrls) {
        await assertSafePublicUrlAsync(u);
      }
    }
  }
  const resp = await fetch(`${base}${req.path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(req.payload),
    signal: AbortSignal.timeout(9e4)
  });
  if (!resp.ok) {
    throw new Error(`Audio submission failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 500)}`);
  }
  const created = await resp.json();
  const taskId = extractTaskId(created);
  if (!opts.wait) {
    return {
      task_id: taskId,
      status: created.status || "queued",
      model: opts.model,
      endpoint: `${base}${req.path}`,
      note: "Audio task submitted. Call get_audio_task with this task_id to check progress and download. Do NOT re-submit blindly."
    };
  }
  const pollIntervalMs = Math.max(3, opts.pollIntervalSec ?? 6) * 1e3;
  const deadline = Date.now() + Math.max(30, opts.maxWaitSec ?? 600) * 1e3;
  while (true) {
    if (Date.now() > deadline) {
      return {
        task_id: taskId,
        status: "timeout",
        note: "Polling timed out before completion. Save task_id and call get_audio_task later instead of re-submitting."
      };
    }
    const taskData = await queryAudioTask(taskId, base, key);
    const status = String(taskData.status || "").toLowerCase();
    if (status === "completed" || status === "succeeded") {
      const audioUrl = extractAudioUrl(taskData) || `${base}/audio/tasks/${taskId}/content`;
      let savedPath;
      if (opts.saveToPath && opts.allowLocalFiles !== false) {
        savedPath = await downloadAudioToFile(taskId, opts.saveToPath, audioUrl, base, key);
      }
      return {
        task_id: taskId,
        status: "completed",
        audio_url: audioUrl,
        saved_path: savedPath,
        raw: taskData
      };
    }
    if (status === "failed" || status === "unverified") {
      return { task_id: taskId, status, raw: taskData };
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }
}
function buildMusicRequest(opts) {
  const payload = {
    model: opts.model,
    messages: [{ role: "user", content: opts.prompt }],
    stream: false
  };
  if (opts.model === "minimax-music-3") {
    if (typeof opts.instrumental === "boolean") payload.instrumental = opts.instrumental;
  } else {
    if (typeof opts.instrumental === "boolean") payload.make_instrumental = opts.instrumental;
    if (opts.tags?.trim()) payload.tags = opts.tags.trim();
    if (opts.title?.trim()) payload.title = opts.title.trim();
  }
  return payload;
}
async function generateMusic(opts) {
  const base = normalizeBaseUrl(opts.baseUrl);
  const key = resolveApiKey(opts.apiKey);
  const payload = buildMusicRequest(opts);
  const resp = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 6e5)
  });
  if (!resp.ok) {
    throw new Error(`Music generation failed (HTTP ${resp.status}): ${(await resp.text()).slice(0, 500)}`);
  }
  const body = await resp.json();
  const content = body.choices?.[0]?.message?.content || "";
  return {
    model: opts.model,
    status: "completed",
    content,
    raw: body
  };
}

export {
  UnsafePublicUrlError,
  isBlockedIp,
  assertSafePublicUrl,
  assertSafePublicUrlAsync,
  safeFetchPublicImage,
  DEFAULT_BASE_URL,
  pricingUrlFromBase,
  fetchModelPricing,
  normalizeBaseUrl,
  catalogUrlFromBase,
  resolveApiKey,
  fetchModelCatalog,
  findCatalogEntry,
  buildVideoRequest,
  extractTaskId,
  extractVideoUrl,
  queryVideoTask,
  downloadVideoToFile,
  submitVideoTask,
  generateOrEditImage,
  originFromBaseUrl,
  pcmL16ToWav,
  buildAudioRequest,
  extractAudioUrl,
  queryAudioTask,
  downloadAudioToFile,
  generateGeminiTts,
  submitAudioTask,
  buildMusicRequest,
  generateMusic
};
