import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.resolve(__dirname, "..", "dist", "index.js");

function runSmokeTest() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [serverEntry], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env },
    });

    let stderr = "";
    let buffer = "";
    const pending = new Map();

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const msg = JSON.parse(trimmed);
        if (msg.id !== undefined && pending.has(msg.id)) {
          const { res } = pending.get(msg.id);
          pending.delete(msg.id);
          res(msg);
        }
      }
    });

    child.on("error", reject);

    function sendRequest(id, method, params = {}) {
      return new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error(`Timeout waiting for ${method} (stderr: ${stderr})`)), 15000);
        pending.set(id, {
          res: (msg) => {
            clearTimeout(timer);
            res(msg);
          },
        });
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    }

    function sendNotification(method, params = {}) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
    }

    (async () => {
      try {
        const initRes = await sendRequest(1, "initialize", {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "smoke-test", version: "0.3.0" },
        });
        assert.equal(initRes.result?.serverInfo?.name, "lxmone-mcp-server");
        assert.equal(initRes.result?.serverInfo?.version, "0.3.0");
        console.log("[PASS] initialize ->", initRes.result.serverInfo);

        sendNotification("notifications/initialized");

        const toolsRes = await sendRequest(2, "tools/list", {});
        const tools = toolsRes.result?.tools || [];
        const toolNames = tools.map((t) => t.name).sort();
        assert.deepEqual(toolNames, [
          "generate_audio",
          "generate_image",
          "generate_music",
          "generate_video",
          "get_audio_task",
          "get_model_pricing",
          "get_video_task",
          "list_multimodal_models",
          "recommend_video_workflow",
        ]);
        for (const t of tools) {
          assert.ok(t.annotations && typeof t.annotations.readOnlyHint === "boolean", `Missing annotations on ${t.name}`);
          const desc = JSON.stringify(t);
          assert.ok(!/\bhappywan-fixed\b/i.test(desc), `Offline happywan-fixed leaked in ${t.name}`);
          assert.ok(!/\bkling-4\.0\b(?!-flash)/i.test(desc), `Offline kling-4.0 leaked in ${t.name}`);
          assert.ok(!/\bclaude\s*3\.0\b/i.test(desc), `Retired Claude 3.0 leaked in ${t.name}`);
        }
        console.log("[PASS] tools/list -> 9 annotated tools:", toolNames.join(", "));

        const listRes = await sendRequest(3, "tools/call", {
          name: "list_multimodal_models",
          arguments: { purpose: "video" },
        });
        const listPayload = JSON.parse(listRes.result.content[0].text);
        assert.ok(listPayload.count > 10, `Expected >10 live video models, got ${listPayload.count}`);
        console.log(`[PASS] list_multimodal_models (video) -> ${listPayload.count} live models`);

        const audioRes = await sendRequest(4, "tools/call", {
          name: "list_multimodal_models",
          arguments: { purpose: "audio" },
        });
        const audioPayload = JSON.parse(audioRes.result.content[0].text);
        assert.ok(audioPayload.count >= 2, `Expected >=2 live audio models, got ${audioPayload.count}`);
        console.log(`[PASS] list_multimodal_models (audio) -> ${audioPayload.count} live models`);

        const pricingRes = await sendRequest(5, "tools/call", {
          name: "get_model_pricing",
          arguments: { purpose: "video", family: "seedance" },
        });
        const pricingText = pricingRes.result.content[0].text;
        assert.ok(!/[¥￥]/.test(pricingText), "Currency symbol leak in get_model_pricing");
        assert.ok(!/multiplier|1\.5x/i.test(pricingText), "Internal multiplier wording leak in get_model_pricing");
        const pricingPayload = JSON.parse(pricingText);
        assert.equal(pricingPayload.currency, "USD");
        assert.ok(pricingPayload.count >= 1, `Expected >=1 priced Seedance models, got ${pricingPayload.count}`);
        console.log(`[PASS] get_model_pricing (video/seedance) -> ${pricingPayload.count} priced models in USD`);

        const recRes = await sendRequest(6, "tools/call", {
          name: "recommend_video_workflow",
          arguments: {
            use_case: "vertical short drama with dialogue and synced audio",
            has_reference_images: true,
            budget_priority: "balanced",
          },
        });
        const recPayload = JSON.parse(recRes.result.content[0].text);
        assert.equal(recPayload.recommended_model, "minimax-h3-8s");
        console.log("[PASS] recommend_video_workflow ->", recPayload.recommended_model);

        const client = await import("../dist/client.js");
        const wav = client.pcmL16ToWav(Buffer.alloc(4800), 24000);
        assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF");
        assert.equal(wav.subarray(8, 12).toString("ascii"), "WAVE");
        assert.equal(wav.length, 4844);
        const grokReq = await client.buildVideoRequest({
          model: "grok-imagine-video-1.5",
          prompt: "test shot",
          duration: 1,
          aspectRatio: "16:9",
          resolution: "480p",
        });
        assert.equal(grokReq.endpoint, "/videos");
        assert.equal(grokReq.payload.duration, 1);
        const happyReq = await client.buildVideoRequest({
          model: "happywan",
          prompt: "long take",
          duration: 30,
          aspectRatio: "16:9",
          resolution: "720p",
        });
        assert.equal(happyReq.payload.seconds, 30);
        const ttsReq = client.buildAudioRequest({ model: "gemini-3.8-flash-tts", text: "Hello", voiceId: "Kore" });
        assert.equal(ttsReq.mode, "gemini_tts");
        assert.equal(ttsReq.path, "/v1beta/models/gemini-3.8-flash-tts:generateContent");
        const seedTTSReq = client.buildAudioRequest({ model: "seed-tts-3.0", text: "Hello" });
        assert.equal(seedTTSReq.mode, "async");
        assert.equal(seedTTSReq.payload.voice_id, "7595864320450236969");
        const seedAudioReq = client.buildAudioRequest({ model: "seed-audio-1.5", text: "Dubbing" });
        assert.equal(seedAudioReq.mode, "async");
        assert.equal(seedAudioReq.path, "/audio/generations");
        assert.equal(seedAudioReq.payload.scenario, "text-reading");
        assert.equal(seedAudioReq.payload.voice_id, "7595864320450236969");
        const musicReq = client.buildMusicRequest({ model: "suno-v5.5", prompt: "Upbeat synth", instrumental: true, title: "Neon" });
        assert.equal(musicReq.make_instrumental, true);
        assert.equal(musicReq.title, "Neon");
        await assert.rejects(
          () => client.buildVideoRequest({ model: "kling-4.5-preview", prompt: "x", referenceImages: ["data:image/png;base64,AAAA"] }),
          /HTTPS URLs/i
        );
        const s26Req = await client.buildVideoRequest({
          model: "seedance-2.6",
          prompt: "cinematic 4K drone shot",
          duration: 10,
          aspectRatio: "16:9",
          resolution: "4K",
        });
        assert.equal(s26Req.endpoint, "/videos");
        assert.equal(s26Req.payload.seconds, 10);
        assert.equal(s26Req.payload.resolution, "4K");
        const s26FlashT = await client.buildVideoRequest({
          model: "seedance-2.6-flash-t",
          prompt: "flat-rate 15s clip",
          duration: 15,
          aspectRatio: "9:16",
          resolution: "720p",
          referenceImages: ["https://cdn.example.com/ref.jpg"],
        });
        assert.equal(s26FlashT.payload.seconds, 15);
        await assert.rejects(
          () => client.buildVideoRequest({ model: "seedance-2.6-flash-t", prompt: "x", referenceImages: ["data:image/png;base64,AAAA"] }),
          /HTTPS URLs/i
        );
        console.log("[PASS] unit builders (WAV, grok Protocol A 1s, happywan seconds, Seedance 2.6 family, audio/TTS/music, URL-only guard)");

        child.kill();
        resolve();
      } catch (err) {
        child.kill();
        reject(err);
      }
    })();
  });
}

runSmokeTest()
  .then(() => {
    console.log("ALL MCP SMOKE TESTS PASSED");
    process.exit(0);
  })
  .catch((err) => {
    console.error("MCP SMOKE TEST FAILED:", err);
    process.exit(1);
  });
