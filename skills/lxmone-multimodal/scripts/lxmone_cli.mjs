#!/usr/bin/env node
/**
 * Zero-dependency CLI helper for the lxmone-multimodal Agent Skill (Node 18+).
 * Docs: https://lxmone.xyz/docs/
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const DEFAULT_BASE = (process.env.LXMONE_BASE_URL || "https://lxmone.xyz/v1").replace(/\/+$/, "");

function parseArgs(argv) {
  const args = { _: [], ref: [] };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "--wait") {
      args.wait = true;
    } else if (tok.startsWith("--")) {
      const key = tok.slice(2);
      const val = argv[++i];
      if (key === "ref") {
        args.ref.push(val);
      } else {
        args[key] = val;
      }
    } else {
      args._.push(tok);
    }
  }
  return args;
}

function requireKey() {
  const key = (process.env.LXMONE_API_KEY || "").trim();
  if (!key) {
    console.error("Missing LXMONE_API_KEY environment variable. Create an account & key at https://lxmone.xyz/register (Docs: https://lxmone.xyz/docs/)");
    process.exit(1);
  }
  return key;
}

async function cmdModels(args) {
  const origin = new URL(DEFAULT_BASE).origin;
  const resp = await fetch(`${origin}/api/v1/docs/model-catalog`);
  if (!resp.ok) throw new Error(`Catalog fetch failed: HTTP ${resp.status}`);
  const body = await resp.json();
  const payload = body?.data && typeof body.data === "object" ? body.data : body;
  const purpose = args.purpose || "video";
  const models = (payload.models || []).filter(
    (m) => m.available === true && (purpose === "all" || m.purpose === purpose)
  );
  console.log(JSON.stringify({ count: models.length, models: models.map((m) => ({ name: m.name, purpose: m.purpose, protocol_id: m.protocol_id, description: m.description })) }, null, 2));
}

async function cmdVideo(args) {
  const key = requireKey();
  const model = args.model || "seedance2.5-720s";
  const lower = model.toLowerCase();
  const duration = Number(args.duration || 8);
  const aspect = args.aspect || "9:16";
  let prompt = args.prompt || "";
  if (!prompt) throw new Error("--prompt is required");

  const refs = args.ref || [];
  let endpoint = "/videos";
  let payload;

  if (["seedance2.5-480", "seedance2.5-480s", "seedance2.5-720", "seedance2.5-720s", "seedance2.5-720c"].includes(lower)) {
    if (refs.length === 0) throw new Error(`${model} requires at least one --ref image/video`);
    const assets = [];
    let imgCount = 0;
    for (const r of refs) {
      if (/^https?:\/\//i.test(r)) {
        assets.push({ category: "image", url: r });
      } else {
        const b64 = (await readFile(r)).toString("base64");
        assets.push({ category: "image", data_base64: b64 });
      }
      imgCount++;
    }
    const missing = [];
    for (let i = 1; i <= imgCount; i++) {
      if (!new RegExp(`@(image|图)\\s*${i}(?!\\d)`, "i").test(prompt)) missing.push(`@image${i}`);
    }
    if (missing.length) prompt = `以 ${missing.join("、")} 为参考，${prompt}`;
    payload = { model, prompt, duration, size: aspect, assets };
  } else {
    payload = {
      model,
      prompt,
      [lower.startsWith("minimax-h3-") ? "seconds" : "duration"]: duration,
      aspect_ratio: aspect,
      resolution: args.resolution || "720p",
    };
    if (refs.length > 0) {
      payload.reference_images = await Promise.all(
        refs.map(async (r) =>
          /^https?:\/\//i.test(r) ? r : `data:image/jpeg;base64,${(await readFile(r)).toString("base64")}`
        )
      );
    }
  }

  const resp = await fetch(`${DEFAULT_BASE}${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) throw new Error(`Submit failed (HTTP ${resp.status}): ${await resp.text()}`);
  const created = await resp.json();
  const taskId = created.id || created.task_id || created.request_id || created.data?.id;
  if (!args.wait) {
    console.log(JSON.stringify({ task_id: taskId, status: created.status || "queued" }, null, 2));
    return;
  }

  while (true) {
    const poll = await fetch(`${DEFAULT_BASE}/videos/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (poll.status === 429 || poll.status === 409) {
      await new Promise((r) => setTimeout(r, 10_000));
      continue;
    }
    const data = await poll.json();
    const st = String(data.status || "").toLowerCase();
    if (st === "completed" || st === "succeeded") {
      const url = data.metadata?.direct_url || data.video_url || data.url || `${DEFAULT_BASE}/videos/${taskId}/content`;
      if (args.out) {
        const dl = await fetch(url, url.endsWith("/content") ? { headers: { Authorization: `Bearer ${key}` } } : {});
        const outPath = path.resolve(args.out);
        await mkdir(path.dirname(outPath), { recursive: true });
        await writeFile(outPath, Buffer.from(await dl.arrayBuffer()));
      }
      console.log(JSON.stringify({ task_id: taskId, status: "completed", video_url: url, saved_path: args.out }, null, 2));
      return;
    }
    if (st === "failed" || st === "unverified") {
      console.error(JSON.stringify({ task_id: taskId, status: st, raw: data }, null, 2));
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 10_000));
  }
}

async function cmdTask(args) {
  const key = requireKey();
  const id = args.id;
  if (!id) throw new Error("--id is required");
  const resp = await fetch(`${DEFAULT_BASE}/videos/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!resp.ok) throw new Error(`Query failed (HTTP ${resp.status}): ${await resp.text()}`);
  const data = await resp.json();
  const url = data.metadata?.direct_url || data.video_url || data.url || "";
  if (args.out && ["completed", "succeeded"].includes(String(data.status || "").toLowerCase())) {
    const dlUrl = url || `${DEFAULT_BASE}/videos/${encodeURIComponent(id)}/content`;
    const dl = await fetch(dlUrl, dlUrl.endsWith("/content") ? { headers: { Authorization: `Bearer ${key}` } } : {});
    const outPath = path.resolve(args.out);
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, Buffer.from(await dl.arrayBuffer()));
  }
  console.log(JSON.stringify({ task_id: id, status: data.status, video_url: url, saved_path: args.out }, null, 2));
}

async function cmdImage(args) {
  const key = requireKey();
  const model = args.model || "gpt-image-2";
  const prompt = args.prompt || "";
  if (!prompt) throw new Error("--prompt is required");
  const resp = await fetch(`${DEFAULT_BASE}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, size: args.size || "1024x1024", n: 1, response_format: "url" }),
  });
  if (!resp.ok) throw new Error(`Image failed (HTTP ${resp.status}): ${await resp.text()}`);
  const body = await resp.json();
  const first = body.data?.[0] || {};
  if (args.out && first.url) {
    const dl = await fetch(first.url);
    const outPath = path.resolve(args.out);
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, Buffer.from(await dl.arrayBuffer()));
  }
  console.log(JSON.stringify({ model, image_url: first.url || "", saved_path: args.out }, null, 2));
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0];

const handlers = { models: cmdModels, video: cmdVideo, task: cmdTask, image: cmdImage };
if (!cmd || !handlers[cmd]) {
  console.error("Usage: node lxmone_cli.mjs <models|video|task|image> [options]");
  process.exit(1);
}

handlers[cmd](args).catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
