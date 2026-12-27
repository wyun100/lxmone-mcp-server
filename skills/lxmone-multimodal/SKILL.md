---
name: lxmone-multimodal
description: Generate AI videos (Seedance 2.5/2.6, Wan 3.0, MiniMax H3, Kling 4.5 Preview, PixVerse v7, HappyWan), images (GPT-Image-2.6, Seedream 5.5, Nano Banana 3), and audio/music (Suno v5.5, Seed TTS 3.0, Gemini 3.8 TTS) via the unified lxmone.xyz multimodal API gateway with live catalog & USD pricing discovery.
---

# lxmone.xyz Multimodal Video, Image & Audio Skill

This skill enables any Agent (Claude Code, Cursor, Codex, OpenCode, Windsurf, Antigravity) to call **99+ live multimodal video, image, and audio models** through a single OpenAI-compatible gateway: **[https://lxmone.xyz/](https://lxmone.xyz/)** (WanYou API).

## Prerequisites

1. Create an account and get an API key (`sk-...`) at **[https://lxmone.xyz/register](https://lxmone.xyz/register)** (Pay-as-you-go with no monthly subscription · API docs: [https://lxmone.xyz/docs/](https://lxmone.xyz/docs/)).
2. Export `LXMONE_API_KEY="sk-..."` in your shell environment. (Listing models and checking USD pricing require no API key.)

## Zero-Dependency CLI Helper

Run `scripts/lxmone_cli.mjs` with Node.js 18+:

### 1. List Live Available Models (No API Key Required)
```bash
node scripts/lxmone_cli.mjs models --purpose video
node scripts/lxmone_cli.mjs models --purpose image
node scripts/lxmone_cli.mjs models --purpose audio
```

### 2. Generate a Video (Seedance 2.5/2.6 / Wan 3.0 / MiniMax H3 / PixVerse v7 / HappyWan)
```bash
# Reference-to-video with local image (auto-encodes base64 + @image1 tag)
node scripts/lxmone_cli.mjs video \
  --model seedance2.5-720s \
  --prompt "Slow dolly-in keeping protagonist identity and lighting consistent" \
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

### 4. Generate or Edit an Image (GPT-Image-2.6 / Seedream 5.5 / Nano Banana 3)
```bash
node scripts/lxmone_cli.mjs image \
  --model gpt-image-2.6 \
  --prompt "Three-view character turnaround sheet, cinematic studio lighting" \
  --size 1536x1024 \
  --out ./character.png
```

### 5. Generate Audio / TTS / AI Music
```bash
node scripts/lxmone_cli.mjs audio --model seed-tts-3.0 --voice 7595864320450236969 --text "Welcome to lxmone.xyz"
node scripts/lxmone_cli.mjs audio-task --id <task_id> --out ./tts.mp3
node scripts/lxmone_cli.mjs audio --model gemini-3.8-flash-tts --text "Hello world" --voice Kore --out ./tts.pcm
node scripts/lxmone_cli.mjs music --model suno-v5.5 --prompt "Ambient cinematic synthwave" --title "Horizon"
```

## Model Selection Quick Rules

- **Flagship 4K & 50-asset multimodal video (Seedance 2.6):** `seedance-2.6` (720p `$0.0552/s`, 1080p `$0.0993/s`, 4K `$0.1214/s`), `seedance-2.6-flash` (from `$0.0398/s`), `seedance-2.6-flash-t` (`$0.7721` flat, public HTTPS URLs only), `seedance-2.6-g` (official relay + video extend/edit), `seedance-2.6-t` (`$1.4339` flat 4–30s 720p).
- **Character & costume consistency (with local base64 reference image):** `seedance2.5-720s` or `seedance2.5h` (up to 4K); `seedance2.5-480s` for fast preview.
- **Pure text-to-video, dynamic action, or 30s flat-rate clips:** `wan3.0-video` / `wan3.0-fixed`.
- **Long single takes (30s–60s):** `pixverse-v7` (up to 60s, 2K + audio), `happywan` / `happywan-prime-fixed` (up to 45s, up to 70 URL refs), `kling-4.5-preview` (10–45s, 480p/1080p).
- **Native dialogue, lip-sync, sound effects, or first/last frame transition:** `minimax-h3-8s` / `minimax-h3-15s` / `minimax-h3-30s`.
- **Keyframes & multi-image editing:** `gpt-image-2.6`, `gpt-image-2.6-flare`, `seedream-5.5` (up to 9 refs), `nano-banana-3`.
