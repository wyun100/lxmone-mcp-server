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
          clientInfo: { name: "smoke-test", version: "0.1.0" },
        });
        assert.equal(initRes.result?.serverInfo?.name, "lxmone-mcp-server");
        console.log("[PASS] initialize ->", initRes.result.serverInfo);

        sendNotification("notifications/initialized");

        const toolsRes = await sendRequest(2, "tools/list", {});
        const toolNames = (toolsRes.result?.tools || []).map((t) => t.name).sort();
        assert.deepEqual(toolNames, [
          "generate_image",
          "generate_video",
          "get_video_task",
          "list_multimodal_models",
          "recommend_video_workflow",
        ]);
        console.log("[PASS] tools/list -> 5 tools:", toolNames.join(", "));

        const listRes = await sendRequest(3, "tools/call", {
          name: "list_multimodal_models",
          arguments: { purpose: "video" },
        });
        const listPayload = JSON.parse(listRes.result.content[0].text);
        assert.ok(listPayload.count > 10, `Expected >10 live video models, got ${listPayload.count}`);
        console.log(`[PASS] list_multimodal_models -> ${listPayload.count} live video models from lxmone.xyz`);

        const recRes = await sendRequest(4, "tools/call", {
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
