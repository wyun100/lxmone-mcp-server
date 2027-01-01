import assert from "node:assert/strict";
import { createRemoteMcpHttpServer } from "../dist/http.js";

const LOCAL_PATH_TEST_AUTH = ["Bearer", ["test", "fixture", "local", "path"].join("-")].join(" ");
const SSRF_TEST_AUTH = ["Bearer", ["test", "fixture", "ssrf", "guard"].join("-")].join(" ");

async function runHttpSmokeTests() {
  const { server, close } = createRemoteMcpHttpServer({
    rateLimitRpm: 12,
    enableRequestLogs: false,
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health endpoint
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.status, "ok");
    console.log("[PASS] GET /health -> 200");

    // 2. OPTIONS CORS preflight
    const opt = await fetch(`${baseUrl}/mcp`, { method: "OPTIONS" });
    assert.equal(opt.status, 204);
    assert.equal(opt.headers.get("access-control-allow-origin"), "*");
    assert.ok((opt.headers.get("access-control-allow-headers") || "").includes("Authorization"));
    assert.ok((opt.headers.get("access-control-allow-headers") || "").includes("X-API-Key"));
    console.log("[PASS] OPTIONS /mcp CORS -> 204");

    // 3. GET /mcp -> 405 structured JSON-RPC error
    const getMcp = await fetch(`${baseUrl}/mcp`);
    assert.equal(getMcp.status, 405);
    const getErr = await getMcp.json();
    assert.equal(getErr.jsonrpc, "2.0");
    assert.equal(getErr.error.code, -32000);
    console.log("[PASS] GET /mcp -> 405 JSON-RPC");

    // 4. Malformed JSON -> 400 -32700
    const badJson = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    });
    assert.equal(badJson.status, 400);
    const badErr = await badJson.json();
    assert.equal(badErr.error.code, -32700);
    console.log("[PASS] POST malformed JSON -> 400 -32700");

    // 5. initialize (plain curl-like Accept: */*, no API key)
    const initResp = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "*/*" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "http-smoke", version: "1.0.0" },
        },
      }),
    });
    assert.equal(initResp.status, 200);
    assert.equal(initResp.headers.get("access-control-allow-origin"), "*");
    const initJson = await initResp.json();
    assert.equal(initJson.result.serverInfo.name, "lxmone-mcp-server");
    console.log("[PASS] POST initialize ->", initJson.result.serverInfo);

    // 6. tools/list without API key
    const listResp = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    });
    assert.equal(listResp.status, 200);
    const listJson = await listResp.json();
    assert.equal(listJson.result.tools.length, 9);
    console.log("[PASS] POST tools/list -> 9 tools");

    // 7. Read-only tools without API key
    const recResp = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "recommend_video_workflow",
          arguments: { use_case: "dialogue short drama", has_reference_images: true },
        },
      }),
    });
    assert.equal(recResp.status, 200);
    const recJson = await recResp.json();
    assert.notEqual(recJson.result.isError, true);
    const recData = JSON.parse(recJson.result.content[0].text);
    assert.equal(recData.recommended_model, "minimax-h3-8s");
    console.log("[PASS] tools/call recommend_video_workflow (no key)");

    const modelsResp = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "list_multimodal_models", arguments: { purpose: "video" } },
      }),
    });
    assert.equal(modelsResp.status, 200);
    const modelsJson = await modelsResp.json();
    assert.notEqual(modelsJson.result.isError, true);
    const modelsData = JSON.parse(modelsJson.result.content[0].text);
    assert.ok(modelsData.count > 10);
    console.log(`[PASS] tools/call list_multimodal_models (no key) -> ${modelsData.count} models`);

    const pricingResp = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "get_model_pricing", arguments: { purpose: "video", family: "seedance" } },
      }),
    });
    assert.equal(pricingResp.status, 200);
    const pricingJson = await pricingResp.json();
    assert.notEqual(pricingJson.result.isError, true);
    const pricingData = JSON.parse(pricingJson.result.content[0].text);
    assert.equal(pricingData.currency, "USD");
    console.log(`[PASS] tools/call get_model_pricing (no key) -> ${pricingData.count} priced models`);

    // 8. Billable tool without API key -> clean guidance error (not 502)
    const genNoKey = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "generate_video", arguments: { prompt: "test" } },
      }),
    });
    assert.equal(genNoKey.status, 200);
    const genNoKeyJson = await genNoKey.json();
    assert.equal(genNoKeyJson.result.isError, true);
    assert.ok(genNoKeyJson.result.content[0].text.includes("https://lxmone.xyz/register"));
    console.log("[PASS] tools/call generate_video (no key) -> clean auth guidance");

    // 9. Remote local-file path injection guard -> blocked even with Authorization header
    const localPathResp = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: LOCAL_PATH_TEST_AUTH,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: {
          name: "generate_video",
          arguments: {
            model: "seedance2.5-720s",
            prompt: "test",
            reference_images: ["/etc/passwd"],
          },
        },
      }),
    });
    assert.equal(localPathResp.status, 200);
    const localPathJson = await localPathResp.json();
    assert.equal(localPathJson.result.isError, true);
    assert.match(localPathJson.result.content[0].text, /Local file paths are not supported/i);
    console.log("[PASS] remote local-file path blocked cleanly");

    // 9b. Remote SSRF bypass vectors on generate_image(gpt-image-2a) -> uniformly blocked
    for (const ssrfUrl of [
      "http://127.0.0.1:8092/health",
      "http://localhost.:8092/health",
      "http://[::ffff:7f00:1]:8092/health",
      "http://[::]:8092/health",
      "http://[64:ff9b::7f00:1]:8092/health",
      "http://x@127.0.0.1:8092/health",
    ]) {
      const ssrfResp = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: SSRF_TEST_AUTH,
          "X-Real-IP": "198.51.100.77",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 8,
          method: "tools/call",
          params: {
            name: "generate_image",
            arguments: {
              model: "gpt-image-2a",
              prompt: "test",
              source_images: [ssrfUrl],
            },
          },
        }),
      });
      assert.equal(ssrfResp.status, 200);
      const ssrfJson = await ssrfResp.json();
      assert.equal(ssrfJson.result.isError, true);
      assert.match(
        ssrfJson.result.content[0].text,
        /(Private or loopback URLs are not permitted|Credentials in URLs are not permitted)/i,
        `Unexpected message for ${ssrfUrl}: ${ssrfJson.result.content[0].text}`
      );
    }
    console.log("[PASS] remote SSRF vectors (localhost., [::ffff:7f00:1], [::], NAT64, creds) blocked cleanly");

    // 10. Rate limit check (limit=12; send extra requests from distinct IP to trigger 429 cleanly)
    let hit429 = false;
    for (let i = 0; i < 15; i++) {
      const r = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Real-IP": "198.51.100.42",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 100 + i, method: "tools/list", params: {} }),
      });
      if (r.status === 429) {
        const j = await r.json();
        assert.equal(j.error.code, -32029);
        hit429 = true;
        break;
      }
    }
    assert.ok(hit429, "Expected per-IP rate limiter to return HTTP 429 JSON-RPC -32029");
    console.log("[PASS] per-IP rate limiter -> 429 JSON-RPC -32029");

    console.log("ALL REMOTE HTTP MCP SMOKE TESTS PASSED");
  } finally {
    await close();
  }
}

runHttpSmokeTests().catch((err) => {
  console.error("REMOTE HTTP MCP SMOKE TEST FAILED:", err);
  process.exit(1);
});
