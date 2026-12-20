# lxmone-mcp-server

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-wyun100-lxmone-mcp-server-baefde01/badge.svg)](https://www.tensorblock.co/mcp/servers/github-wyun100-lxmone-mcp-server-baefde01)

[![npm version](https://img.shields.io/npm/v/lxmone-mcp-server.svg)](https://www.npmjs.com/package/lxmone-mcp-server)

**MCP Server & Agent Skill (2-in-1) for unified AI video & image generation via [lxmone.xyz](https://lxmone.xyz/) (万有引力 API)** — let Claude Desktop, Cursor, Claude Code, Windsurf, or Cherry Studio generate videos with **Seedance 2.5, Wan 3.0, MiniMax H3, Grok Imagine Video** and images with **GPT Image 2, Seedream 5.0 Pro, Nano Banana** in one sentence (with live model catalog sync).

> 🔑 **Create Account & Get API Key (Pay-as-you-go · Alipay & USDT/USDC):** [https://lxmone.xyz/register](https://lxmone.xyz/register) · 📖 **API Docs (EN/ZH):** [https://lxmone.xyz/docs/](https://lxmone.xyz/docs/) · 🧩 **Live Model Plaza:** [https://lxmone.xyz/model-plaza](https://lxmone.xyz/model-plaza)  
> 🎬 **Want a visual infinite canvas for multi-shot AI short dramas & e-commerce workflows?** Try **[WanYou Studio / 万有影力 (wyyl.pro)](https://wyyl.pro/)** ([Workflow Guides](https://wyyl.pro/guides/)).

---

## Features / 核心特性

- **8 Ready-to-Use MCP Tools (`stdio`, v0.2.0)**:
  - `list_multimodal_models` — Live zero-auth catalog sync from `https://lxmone.xyz/api/v1/docs/model-catalog` (90+ available models, filterable by `video` / `image` / `audio` / `language` / family).
  - `generate_video` — Unified submission for Protocol A (`/v1/videos`) and Protocol B (`/v1/videos/generations`), supporting `360p`–`4K`, `1–60s` durations (e.g. `gemini-omni-1.2-flash`, `grok-imagine-video-1.5`, `happywan`, `kling-4.5`, `pixverse-v7`, `muse2-video`, `wan3.0-fixed`), auto-encoding local image files to base64, and auto-injecting Seedance 2.5 `@image1` prompt tags.
  - `get_video_task` — Safe async polling & MP4 download by `task_id` without ever double-billing.
  - `generate_image` — Text-to-image (`/v1/images/generations`) & 1–3 image editing (`/v1/images/edits` multipart) with GPT Image 2 / Seedream 5.0 Pro / Nano Banana.
  - `generate_audio` — Speech, dubbing & TTS via `seed-tts-3.0`, `seed-audio-1.5` (`/v1/audio/generations`), and `gemini-3.8-flash-tts` (`/v1beta` raw PCM, auto-wrapped to WAV when saving `.wav`).
  - `get_audio_task` — Safe async polling & download for `seed-audio-1.5` / `seed-tts-3.0` tasks without re-billing.
  - `generate_music` — Synchronous AI music via `suno-v5.5` or `minimax-music-3` (600s timeout, zero auto-retry).
  - `recommend_video_workflow` — Recommends the best model & parameters for short drama consistency, dialogue/SFX, action motion, or low-cost previewing.
- **2-in-1 Agent Skill Included**: Ships with [`skills/lxmone-multimodal/SKILL.md`](./skills/lxmone-multimodal/SKILL.md) + a zero-dependency Node 18+ CLI helper so you can install it directly with `npx skills add wyun100/lxmone-mcp-server`.
- **Instant `npx` Execution**: Published on npm as [`lxmone-mcp-server`](https://www.npmjs.com/package/lxmone-mcp-server) — run `npx -y lxmone-mcp-server` immediately with zero build required (or `npx -y github:wyun100/lxmone-mcp-server` directly from GitHub).

---

## Quick Start (MCP Clients) / 快速接入

### 1. Get an API Key
Sign up and create an API Key (`sk-...`) at **[https://lxmone.xyz/register](https://lxmone.xyz/register)** (Pay-as-you-go via Alipay CNY or USDT/USDC USD, no monthly subscription — [API Docs](https://lxmone.xyz/docs/)).  
*(Note: `list_multimodal_models` and `recommend_video_workflow` work immediately without an API key.)*

### 2. Claude Desktop / Cursor / Windsurf / Cherry Studio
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

*(You can also run directly from GitHub without npm using `"args": ["-y", "github:wyun100/lxmone-mcp-server"]`.)*

> **Proxy tip (Node 22+/24+):** If your environment accesses `lxmone.xyz` through an HTTP proxy (e.g. `http://127.0.0.1:7897`), add `"NODE_USE_ENV_PROXY": "1"` and `"HTTPS_PROXY": "http://127.0.0.1:7897"` inside `"env"`.

### 3. Claude Code (CLI)
```bash
claude mcp add lxmone -e LXMONE_API_KEY=sk-your-key-from-lxmone-xyz -- npx -y lxmone-mcp-server
```

### 4. Install as an Agent Skill (Claude Code / Codex / OpenCode / Antigravity)
```bash
npx skills add wyun100/lxmone-mcp-server
```

### 5. Run with Docker
```bash
docker build -t lxmone-mcp-server .
docker run -i --rm -e LXMONE_API_KEY=sk-your-key lxmone-mcp-server
```

---

## Example Prompts / 对话示例

- *"List the latest Seedance and MiniMax video models available on lxmone.xyz."*
- *"Use `generate_image` with `gpt-image-2` to create a 9:16 portrait of a cyberpunk detective in rain, save it to `./hero.png`, then call `generate_video` with `seedance2.5-720s` using `./hero.png` as the reference image."*
- *"Check the status of video task `vid_123456` and download the finished MP4 to `./output/shot1.mp4`."*
- *"Recommend the best model and parameters for an 8-second vertical short drama dialogue shot with synced audio."*

---

## Glama & MCP Directory Verification

This server is packaged with `Dockerfile`, `glama.json`, `smithery.yaml`, and `server.json` for automated directory inspection and hosting.

<a href="https://glama.ai/mcp/servers/@wyun100/lxmone-mcp-server">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/@wyun100/lxmone-mcp-server/badge" alt="lxmone-mcp-server MCP server" />
</a>

Visit our listing on the [Glama MCP Server Directory](https://glama.ai/mcp/servers/@wyun100/lxmone-mcp-server) to try the server before installing:

- Browse `lxmone-mcp-server`'s tools, input schemas, and quality score on [Glama](https://glama.ai/mcp/servers/@wyun100/lxmone-mcp-server).
- Test the server online directly in your browser using [MCP Inspector](https://glama.ai/mcp/inspector).

---

## 中文说明

`lxmone-mcp-server` 是面向 **万有引力 API（[https://lxmone.xyz/](https://lxmone.xyz/)）** 的开源 MCP Server 与 Agent Skill 二合一接入包：

1. 在 [https://lxmone.xyz/](https://lxmone.xyz/) 获取 API Key（`sk-...`），配置到 `LXMONE_API_KEY` 环境变量即可使用（默认底座地址已指向 `https://lxmone.xyz/v1`）。
2. 自动适配 `Seedance 2.5`（原生 `assets` + 本地图片自动转 base64 + 自动补全 `@image1` 提示词引用）、`Wan 3.0`、`MiniMax H3`（首尾帧/原生对白音效）以及 `GPT Image 2` / `Seedream 5.0 Pro` / `Nano Banana` 生图与多图编辑协议，并通过 `https://lxmone.xyz/api/v1/docs/model-catalog` 免密钥实时同步最新上下架模型。
3. 如果需要多人协作或可视化的多镜短剧/电商无限画布工作台，推荐配合 **[万有影力（https://wyyl.pro/）](https://wyyl.pro/)** 使用。

---

## Development & Smoke Test

```bash
npm install
npm run build
npm test
```

## License

MIT License — see [LICENSE](./LICENSE).
