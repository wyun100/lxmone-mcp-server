# Automated Installation Guide for AI Assistants (Cline / Claude Code / Cursor)

This file provides step-by-step instructions for an AI coding assistant to configure **`lxmone-mcp-server`** (`v0.3.0`, unified AI video, image, and audio/music MCP server via `https://lxmone.xyz/`).

## 1. Prerequisites
- Node.js 18+ (`npx` available in PATH)
- An API key (`sk-...`) from [https://lxmone.xyz/register](https://lxmone.xyz/register) (Pay-as-you-go with no monthly subscription · API docs: [https://lxmone.xyz/docs/](https://lxmone.xyz/docs/)) for generation/query tools.
  *(Listing live available models with `list_multimodal_models`, checking USD rates with `get_model_pricing`, and workflow recommendations with `recommend_video_workflow` work without an API key.)*

## 2. Option A — Remote MCP (Streamable HTTP, Zero Install)
Add the following entry under `"mcpServers"` to connect directly to `https://lxmone.xyz/mcp`:

```json
{
  "mcpServers": {
    "lxmone": {
      "url": "https://lxmone.xyz/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_LXMONE_API_KEY"
      }
    }
  }
}
```

*(The `Authorization` header may be omitted for read-only `list_multimodal_models`, `get_model_pricing`, and `recommend_video_workflow` calls; `X-API-Key` is also accepted.)*

## 3. Option B — Local `stdio` (`npx`)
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
1. Call `list_multimodal_models` with `{ "purpose": "video" }` — it should return 40+ live video models (including `seedance2.5-720s`, `wan3.0-video`, `minimax-h3-8s`, `kling-4.5-preview`, `pixverse-v7`, `happywan`).
2. Call `get_model_pricing` with `{ "purpose": "video" }` — it should return live USD pricing per model.
3. Call `recommend_video_workflow` to verify offline tool execution.
