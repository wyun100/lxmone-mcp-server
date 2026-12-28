# lxmone-mcp-server

[![wyun100/lxmone-mcp-server MCP server](https://glama.ai/mcp/servers/wyun100/lxmone-mcp-server/badges/score.svg)](https://glama.ai/mcp/servers/wyun100/lxmone-mcp-server)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-wyun100-lxmone-mcp-server-baefde01/badge.svg)](https://www.tensorblock.co/mcp/servers/github-wyun100-lxmone-mcp-server-baefde01)
[![npm version](https://img.shields.io/npm/v/lxmone-mcp-server.svg)](https://www.npmjs.com/package/lxmone-mcp-server)

**MCP Server & Agent Skill (2-in-1) for unified AI video, image, and audio/music generation via [lxmone.xyz](https://lxmone.xyz/) (WanYou API)** — let Claude Desktop, Cursor, Claude Code, Windsurf, or Cherry Studio generate videos with **Seedance 2.5/2.6 (up to 4K), Wan 3.0 (30s flat-rate), MiniMax H3 (native dialogue/SFX), Kling 4.5 Preview, PixVerse v7 (up to 60s), HappyWan (up to 45s / 70 refs), Grok Imagine 1.5**, images with **GPT-Image-2.6, Seedream 5.5 (9 refs), Nano Banana 3, Midjourney v8.2**, and audio/music with **Suno v5.5, MiniMax Music 3, Seed TTS 3.0, Gemini 3.8 Flash TTS** through one API key with live catalog and USD pricing sync.

> 🌐 **Remote MCP (Streamable HTTP, Zero Install):** `https://lxmone.xyz/mcp` · 🔑 **Get API Key (Pay-as-you-go, Zero Monthly Fee):** [https://lxmone.xyz/register](https://lxmone.xyz/register) · 📖 **API Docs (EN/ZH):** [https://lxmone.xyz/docs/](https://lxmone.xyz/docs/) · 🧩 **Live Model Plaza & USD Pricing:** [https://lxmone.xyz/model-plaza](https://lxmone.xyz/model-plaza)

---

## Features / 核心特性

- **9 Ready-to-Use MCP Tools (`stdio`, `v0.3.0`) with MCP Tool Annotations**:
  - `list_multimodal_models` *(no API key required)* — Live catalog sync from `https://lxmone.xyz/api/v1/docs/model-catalog` (99+ online models, filterable by `video` / `image` / `audio` / `language` / family).
  - `get_model_pricing` *(no API key required)* — Live pay-as-you-go USD pricing lookup (per-second, flat per-clip, per-image, per-1M tokens) from `https://lxmone.xyz/model-plaza`.
  - `recommend_video_workflow` *(no API key required)* — Recommends the best live model & parameters for short-drama consistency, 30s–60s long single takes, dialogue/SFX, action motion, or fast previews.
  - `generate_video` — Unified submission across Protocol A (`/v1/videos`) and Protocol B (`/v1/videos/generations`), supporting `360p`–`4K`, `1–60s` durations (`seedance-2.6`, `seedance-2.6-flash`, `seedance-2.6-flash-t`, `seedance-2.6-g`, `seedance-2.6-t`, `seedance2.5-720s`, `seedance2.5h`, `wan3.0-video`, `wan3.0-fixed`, `minimax-h3-8s`/`15s`/`30s`, `kling-4.5-preview`, `pixverse-v7`, `happywan`, `happywan-prime-fixed`, `grok-imagine-video-1.5`, `gemini-omni-1.2-flash`), auto-encoding local image files to base64 where supported, and auto-injecting Seedance 2.5 `@image1` tags.
  - `get_video_task` — Safe async polling & MP4 download by `task_id` without double-billing.
  - `generate_image` — Text-to-image (`/v1/images/generations`) & multi-image reference editing (`/v1/images/edits`) with `gpt-image-2.6`, `gpt-image-2.6-flare`, `seedream-5.5`, `nano-banana-3`, and `Midjourney-v8.2`.
  - `generate_audio` — Speech, dubbing & TTS via `seed-tts-3.0`, `seed-audio-1.5` (`/v1/audio/generations`), and `gemini-3.8-flash-tts` (`/v1beta` raw PCM, auto-wrapped to WAV when saving `.wav`).
  - `get_audio_task` — Safe async polling & download for `seed-audio-1.5` / `seed-tts-3.0` tasks without re-billing.
  - `generate_music` — Synchronous AI music via `suno-v5.5` or `minimax-music-3` (600s timeout, zero automatic retry).
- **2-in-1 Agent Skill Included**: Ships with [`skills/lxmone-multimodal/SKILL.md`](./skills/lxmone-multimodal/SKILL.md) + a zero-dependency Node 18+ CLI helper so you can install it directly with `npx skills add wyun100/lxmone-mcp-server`.
- **Dual Transport (`Streamable HTTP` + `stdio`) & Docker Ready**: Connect directly to **`https://lxmone.xyz/mcp`** with zero installation (Cursor / Claude / Smithery / Glama), or run locally via `npx -y lxmone-mcp-server` / Docker.

### Seedance 2.6 Live Lines (Protocol A `/v1/videos`)

| Model ID | Duration & Resolution | Live USD Pricing | Notes & Docs |
| --- | --- | --- | --- |
| `seedance-2.6` | 5–30s · 720p / 1080p / 4K | `$0.0552/s` (720p) · `$0.0993/s` (1080p) · `$0.1214/s` (4K) | Up to 50 assets, native audio · [Docs](https://lxmone.xyz/models/seedance-2-6-api) |
| `seedance-2.6-flash` | 4–30s · 480p / 720p / 1080p | From `$0.0398/s` (480p) · `$0.0486/s` (720p) | Fast iteration, up to 20 assets · [Docs](https://lxmone.xyz/models/seedance-2-6-flash-api) |
| `seedance-2.6-flash-t` | 4–30s · 480p / 720p | `$0.7721` flat / request | Public HTTPS URLs only (10 img + 5 aud) · [Docs](https://lxmone.xyz/models/seedance-2-6-flash-t-api) |
| `seedance-2.6-g` | 4–30s · 720p / 1080p / 4K | From `$0.0993/s` (720p) | Official relay + video extend/edit · [Docs](https://lxmone.xyz/models/seedance-2-6-g-api) |
| `seedance-2.6-t` | 4–30s · fixed 720p | `$1.4339` flat / request | Flat-rate up to 30s, 50 assets, native audio · [Docs](https://lxmone.xyz/models/seedance-2-6-t-api) |

---

## Quick Start (MCP Clients) / 快速接入

### 1. Remote MCP (Streamable HTTP — Zero Install, Recommended)
Connect directly to our stateless hosted endpoint **`https://lxmone.xyz/mcp`** from Cursor, Claude, Windsurf, Smithery, or Glama:

- **No API key required** for `initialize`, `tools/list`, `list_multimodal_models`, `get_model_pricing`, and `recommend_video_workflow`.
- **Billable generation & task tools** read your user key from `Authorization: Bearer sk-...` (or `X-API-Key: sk-...`). Get a key at **[https://lxmone.xyz/register](https://lxmone.xyz/register)**.

**Cursor / Windsurf / Remote MCP JSON (`.cursor/mcp.json`):**
```json
{
  "mcpServers": {
    "lxmone": {
      "url": "https://lxmone.xyz/mcp",
      "headers": {
        "Authorization": "Bearer sk-your-key-from-lxmone-xyz"
      }
    }
  }
}
```

**Claude Code (CLI — Streamable HTTP):**
```bash
claude mcp add --transport http lxmone https://lxmone.xyz/mcp --header "Authorization: Bearer sk-your-key-from-lxmone-xyz"
```

### 2. Local `stdio` — Get an API Key
Sign up and create an API Key (`sk-...`) at **[https://lxmone.xyz/register](https://lxmone.xyz/register)** (Pay-as-you-go with no monthly subscription — [API Docs](https://lxmone.xyz/docs/)).  
*(Note: `list_multimodal_models`, `get_model_pricing`, and `recommend_video_workflow` work immediately without an API key.)*

### 3. Local `stdio` — Claude Desktop / Cursor / Windsurf / Cherry Studio
Add this snippet to your MCP configuration (`claude_desktop_config.json`, `.cursor/mcp.json`, or Windsurf MCP settings):

```json
{
  "mcpServers": {
    "lxmone": {
      "command": "npx",
      "args": ["-y", "lxmone-mcp-server"],
      "env": {
        "LXMONE_API_KEY": "sk-your-key-from-lxmone-xyz"
      }
    }
  }
}
```

*(Published on npm as [`lxmone-mcp-server`](https://www.npmjs.com/package/lxmone-mcp-server).)*

> **Proxy tip (Node 22+/24+):** If your environment accesses `lxmone.xyz` through an HTTP proxy (e.g. `http://127.0.0.1:7897`), add `"NODE_USE_ENV_PROXY": "1"` and `"HTTPS_PROXY": "http://127.0.0.1:7897"` inside `"env"`.

### 4. Local `stdio` — Claude Code (CLI)
```bash
claude mcp add lxmone -e LXMONE_API_KEY=sk-your-key-from-lxmone-xyz -- npx -y lxmone-mcp-server
```

### 5. Install as an Agent Skill (Claude Code / Codex / OpenCode / Antigravity)
```bash
npx skills add wyun100/lxmone-mcp-server
```

### 6. Run with Docker
```bash
docker build -t lxmone-mcp-server .
docker run -i --rm -e LXMONE_API_KEY=sk-your-key lxmone-mcp-server
```

---

## Example Prompts / 对话示例

- *"List the latest Seedance 2.5/2.6, Wan 3.0, and Kling 4.5 video models available on lxmone.xyz and show their USD pricing."*
- *"Use `generate_image` with `gpt-image-2.6` to create a 9:16 portrait of a cyberpunk detective in rain, save it to `./hero.png`, then call `generate_video` with `seedance2.5-720s` using `./hero.png` as the reference image."*
- *"Check the status of video task `vid_123456` and download the finished MP4 to `./output/shot1.mp4`."*
- *"Recommend the best model and parameters for a 30-second vertical short drama shot with synced dialogue."*

---

## Glama & MCP Directory Verification

This server is packaged with `Dockerfile`, `glama.json`, `smithery.yaml`, and `server.json` for automated directory inspection and hosting.

<a href="https://glama.ai/mcp/servers/wyun100/lxmone-mcp-server">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/wyun100/lxmone-mcp-server/badge" alt="lxmone-mcp-server MCP server" />
</a>

Visit our listing on the [Glama MCP Server Directory](https://glama.ai/mcp/servers/wyun100/lxmone-mcp-server) to try the server before installing:

- Browse `lxmone-mcp-server`'s 9 tools, input schemas, and quality score on [Glama](https://glama.ai/mcp/servers/wyun100/lxmone-mcp-server).
- Test the server online directly in your browser using [MCP Inspector](https://glama.ai/mcp/inspector).

---

## 中文说明

`lxmone-mcp-server` 是面向 **万有引力 API（[https://lxmone.xyz/](https://lxmone.xyz/)）** 的开源 MCP Server 与 Agent Skill 二合一接入包：

1. 在 [https://lxmone.xyz/register](https://lxmone.xyz/register) 获取 API Key（`sk-...`），配置到 `LXMONE_API_KEY` 环境变量即可使用（默认地址指向 `https://lxmone.xyz/v1`）。
2. 自动适配 `Seedance 2.5/2.6`（原生 `assets` + 本地图片自动转 base64 + 自动补全 `@image1` 提示词引用）、`Wan 3.0`（支持 30 秒一口价）、`MiniMax H3`（首尾帧/原生对白音效）、`Kling 4.5 Preview`、`PixVerse v7`（最长 60 秒）、`HappyWan`（最长 45 秒/70 参考素材）、`GPT-Image-2.6` / `Seedream 5.5` / `Nano Banana 3` 以及 `Suno v5.5` / `Seed TTS 3.0` / `Gemini 3.8 Flash TTS`，并支持免密钥实时拉取在线模型目录与美元价格。

---

## Official `lxmone.xyz` Open-Source Ecosystem

| Integration | Install / Live Listing | Source Repository |
| --- | --- | --- |
| **Dify Marketplace Plugin** | [Official Dify Marketplace](https://marketplace.dify.ai/plugin/wyun100/lxmone_video_api) | [wyun100/dify-plugin-lxmone](https://github.com/wyun100/dify-plugin-lxmone) |
| **ComfyUI Custom Nodes + 4K Workflows** | `comfy node install comfyui-wanyou-api` · [Civitai](https://civitai.com/models/3096791) | [wyun100/ComfyUI-WanYou-API](https://github.com/wyun100/ComfyUI-WanYou-API) |
| **n8n Community Node & Templates** | `npm install n8n-nodes-lxmone` | [wyun100/n8n-nodes-lxmone](https://github.com/wyun100/n8n-nodes-lxmone) |
| **Open WebUI Video & Image Tool** | [Open WebUI Community](https://openwebui.com/) | [wyun100/openwebui-lxmone-video](https://github.com/wyun100/openwebui-lxmone-video) |
| **Seedance 2.6 Python / TS / cURL Examples** | [Cost Calculator](https://lxmone.xyz/tools/ai-video-api-cost-calculator?utm_source=github) | [wyun100/seedance-2.6-api-examples](https://github.com/wyun100/seedance-2.6-api-examples) |

---

## Development & Smoke Test

```bash
npm install
npm run build
npm run typecheck
npm test
```

## License

MIT License — see [LICENSE](./LICENSE).
