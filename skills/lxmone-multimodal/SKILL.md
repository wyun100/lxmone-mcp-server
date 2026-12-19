---
name: lxmone-multimodal
description: Generate AI videos (Seedance 2.5, Wan 3.0, MiniMax H3) and images (GPT Image 2, Seedream 5.0 Pro, Nano Banana) via the unified lxmone.xyz multimodal API gateway with live catalog discovery. Use when the user asks to generate/edit images or videos, list available multimodal models, or check video task progress using lxmone.xyz.
---

# lxmone.xyz Multimodal Video & Image Skill

This skill enables any Agent (Claude Code, Cursor, Codex, OpenCode, Windsurf, Antigravity) to call **80+ multimodal video and image models** through a single OpenAI-compatible gateway: **[https://lxmone.xyz/](https://lxmone.xyz/)** (万有引力 API).

## Prerequisites

1. Create an account and get an API key (`sk-...`) at **[https://lxmone.xyz/register](https://lxmone.xyz/register)** (Pay-as-you-go via Alipay CNY or USDT/USDC USD, no monthly subscription · API docs: [https://lxmone.xyz/docs/](https://lxmone.xyz/docs/)).
2. Export `LXMONE_API_KEY="sk-..."` in your shell environment. (Listing models requires no API key.)

## Zero-Dependency CLI Helper

Run `scripts/lxmone_cli.mjs` with Node.js 18+:

### 1. List Live Available Models (No API Key Required)
```bash
node scripts/lxmone_cli.mjs models --purpose video
node scripts/lxmone_cli.mjs models --purpose image
node scripts/lxmone_cli.mjs models --purpose audio
```

### 2. Generate a Video (Seedance 2.5 / Wan 3.0 / MiniMax H3)
```bash
# Reference-to-video with local image (auto-encodes base64 + @image1 tag)
node scripts/lxmone_cli.mjs video \
  --model seedance2.5-720s \
  --prompt "镜头缓慢推进，保持角色外观与光影一致" \
  --aspect 9:16 \
  --duration 8 \
  --ref ./character.png \
  --wait \
  --out ./shot1.mp4

# Text-to-video with Wan 3.0
node scripts/lxmone_cli.mjs video \
  --model wan3.0-video \
  --prompt "Rainy neon street in cyberpunk Tokyo, smooth drone tracking shot" \
  --aspect 16:9 \
  --duration 8
```

### 3. Check or Download an Existing Video Task (No Re-Billing)
```bash
node scripts/lxmone_cli.mjs task --id <task_id> --out ./shot1.mp4
```

### 4. Generate or Edit an Image (GPT Image 2 / Seedream 5.0 Pro)
```bash
node scripts/lxmone_cli.mjs image \
  --model gpt-image-2 \
  --prompt "Three-view character turnaround sheet, cinematic studio lighting" \
  --size 1536x1024 \
  --out ./character.png
```

### 5. Generate Audio / TTS / AI Music
```bash
node scripts/lxmone_cli.mjs audio --model seed-tts-3.0 --text "Welcome to lxmone.xyz"
node scripts/lxmone_cli.mjs audio-task --id <task_id> --out ./tts.mp3
node scripts/lxmone_cli.mjs audio --model gemini-3.8-flash-tts --text "Hello world" --voice Kore --out ./tts.pcm
node scripts/lxmone_cli.mjs music --model suno-v5.5 --prompt "Ambient cinematic synthwave" --title "Horizon"
```

## Model Selection Quick Rules

- **Character & costume consistency (with reference image):** `seedance2.5-720s` (or `seedance2.5-480s` for fast preview). Requires at least 1 reference image/video.
- **Pure text-to-video or strong camera/action dynamics:** `wan3.0-video`.
- **Native dialogue, lip-sync, sound effects, or first/last frame transition:** `minimax-h3-8s` / `minimax-h3-15s` / `minimax-h3-30s`.
- **Keyframes & multi-image editing:** `gpt-image-2`, `seedream-5.0-pro`.

> Need a visual infinite-canvas workspace for multi-shot short dramas? See **[万有影力 (https://wyyl.pro/)](https://wyyl.pro/)**.
