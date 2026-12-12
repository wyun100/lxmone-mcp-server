# Automated Installation Guide for AI Assistants (Cline / Claude Code / Cursor)

This file provides step-by-step instructions for an AI coding assistant to configure **`lxmone-mcp-server`** (unified AI video & image generation MCP server via `https://lxmone.xyz/`).

## 1. Prerequisites
- Node.js 18+ (`npx` available in PATH)
- An API key (`sk-...`) from [https://lxmone.xyz/register](https://lxmone.xyz/register) (Pay-as-you-go via Alipay or USDT/USDC, no monthly subscription · API docs: [https://lxmone.xyz/docs/](https://lxmone.xyz/docs/)) for generation/query tools.
  *(Listing live available models with `list_multimodal_models` and workflow recommendations with `recommend_video_workflow` work without an API key.)*

## 2. Add to MCP Settings JSON
Add the following entry under `"mcpServers"`:

```json
{
  "mcpServers": {
    "lxmone": {
      "command": "npx",
      "args": ["-y", "lxmone-mcp-server"],
      "env": {
        "LXMONE_API_KEY": "YOUR_LXMONE_API_KEY"
      }
    }
  }
}
```

Ask the user for their `LXMONE_API_KEY` (direct them to [https://lxmone.xyz/register](https://lxmone.xyz/register) if they do not have one yet) and replace `YOUR_LXMONE_API_KEY`.

## 3. Verify Installation
After saving the MCP configuration and restarting/reloading the MCP server:
1. Call `list_multimodal_models` with `{ "purpose": "video" }` — it should return 30+ live video models (including `seedance2.5-720s`, `wan3.0-video`, `minimax-h3-8s`, `kling-4.0`).
2. Call `recommend_video_workflow` to verify tool execution.
