#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  DEFAULT_BASE_URL,
  downloadAudioToFile,
  downloadVideoToFile,
  extractAudioUrl,
  extractVideoUrl,
  fetchModelCatalog,
  generateMusic,
  generateOrEditImage,
  queryAudioTask,
  queryVideoTask,
  submitAudioTask,
  submitVideoTask,
} from "./client.js";

const server = new McpServer({
  name: "lxmone-mcp-server",
  version: "0.2.0",
});

server.tool(
  "list_multimodal_models",
  "List live available AI video, image, audio, and LLM models from lxmone.xyz (no API key required). Use this before choosing a model ID.",
  {
    purpose: z
      .enum(["video", "image", "audio", "language", "all"])
      .default("video")
      .describe("Filter models by purpose: video, image, audio, language, or all"),
    family: z
      .string()
      .optional()
      .describe("Optional model family substring filter, e.g. 'seedance', 'wan', 'minimax', 'kling', 'gpt-image'"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async ({ purpose, family, base_url }) => {
    let models = await fetchModelCatalog(base_url, true);
    if (purpose !== "all") {
      models = models.filter((m) => m.purpose === purpose);
    }
    if (family && family.trim()) {
      const needle = family.trim().toLowerCase();
      models = models.filter(
        (m) =>
          m.name.toLowerCase().includes(needle) ||
          (m.family || "").toLowerCase().includes(needle) ||
          (m.description || "").toLowerCase().includes(needle)
      );
    }

    const summary = models.map((m) => ({
      name: m.name,
      purpose: m.purpose,
      family: m.family || "",
      protocol_id: m.protocol_id || "",
      resolutions: m.capabilities?.resolutions || [],
      duration_range:
        m.capabilities?.fixed_seconds?.length
          ? `${m.capabilities.fixed_seconds.join("/")}s`
          : m.capabilities?.min_seconds || m.capabilities?.max_seconds
            ? `${m.capabilities.min_seconds ?? ""}-${m.capabilities.max_seconds ?? ""}s`
            : "",
      description: m.description || "",
    }));

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              source: "https://lxmone.xyz/api/v1/docs/model-catalog",
              count: summary.length,
              models: summary,
              docs: "https://lxmone.xyz/docs/",
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  "generate_video",
  "Submit an AI video generation task to lxmone.xyz (Seedance 2.5, Wan 3.0, MiniMax H3, Kling 4.0, Grok Imagine Video). Automatically adapts protocol payloads, encodes local image files to base64, and injects @image1 tags for Seedance 2.5. Requires LXMONE_API_KEY.",
  {
    model: z
      .string()
      .default("seedance2.5-720s")
      .describe("Model ID from list_multimodal_models (e.g. seedance2.5-720s, wan3.0-video, minimax-h3-8s, kling-4.0)"),
    prompt: z.string().min(1).describe("Detailed scene, character motion, camera movement, and lighting prompt"),
    duration: z.number().int().min(1).max(60).default(8).describe("Target duration in seconds (1-60 depending on model)"),
    aspect_ratio: z
      .enum(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"])
      .default("9:16")
      .describe("Output aspect ratio"),
    resolution: z.enum(["360p", "480p", "720p", "1080p", "2K", "4K"]).default("720p").describe("Output resolution"),
    reference_images: z
      .array(z.string())
      .optional()
      .describe("Optional array of local image file paths or public HTTPS image URLs"),
    reference_videos: z.array(z.string()).optional().describe("Optional array of public HTTPS reference video URLs"),
    reference_audios: z.array(z.string()).optional().describe("Optional array of public HTTPS reference audio URLs"),
    last_frame_image: z
      .string()
      .optional()
      .describe("Optional end-frame image path or URL (supported by minimax-h3-8s first/last frame transition)"),
    wait: z
      .boolean()
      .default(false)
      .describe("If false (recommended for fast MCP response), returns task_id immediately; if true, polls until completed"),
    save_to_path: z
      .string()
      .optional()
      .describe("Optional local .mp4 file path to download the finished video when wait=true"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async (args) => {
    const result = await submitVideoTask({
      model: args.model,
      prompt: args.prompt,
      duration: args.duration,
      aspectRatio: args.aspect_ratio,
      resolution: args.resolution,
      referenceImages: args.reference_images,
      referenceVideos: args.reference_videos,
      referenceAudios: args.reference_audios,
      lastFrameImage: args.last_frame_image,
      wait: args.wait,
      saveToPath: args.save_to_path,
      baseUrl: args.base_url,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "get_video_task",
  "Query the status and retrieve the video URL of an existing lxmone.xyz video task by task_id, with optional download to a local MP4 file. Requires LXMONE_API_KEY.",
  {
    task_id: z.string().min(1).describe("The task_id returned by generate_video"),
    save_to_path: z.string().optional().describe("Optional local .mp4 path to download the video once completed"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async ({ task_id, save_to_path, base_url }) => {
    const taskData = await queryVideoTask(task_id, base_url);
    const status = String(taskData.status || "").toLowerCase();
    const videoUrl = extractVideoUrl(taskData);
    let savedPath: string | undefined;

    if ((status === "completed" || status === "succeeded") && save_to_path) {
      savedPath = await downloadVideoToFile(task_id, save_to_path, videoUrl, base_url);
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              task_id,
              status: taskData.status || "unknown",
              progress: taskData.progress,
              video_url: videoUrl,
              saved_path: savedPath,
              raw: taskData,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  "generate_image",
  "Generate a new image or edit 1-3 source images using GPT Image 2, Seedream 5.0 Pro, or Nano Banana via lxmone.xyz. Requires LXMONE_API_KEY.",
  {
    model: z
      .string()
      .default("gpt-image-2")
      .describe("Image model ID (e.g. gpt-image-2, gpt-image-2.6, seedream-5.0-pro, gpt-image-2a, nana-banana-2.1)"),
    prompt: z.string().min(1).describe("Image generation or editing instruction"),
    size: z.string().default("1024x1024").describe("Target dimensions, e.g. 1024x1024, 1536x1024, 1024x1536"),
    source_images: z
      .array(z.string())
      .optional()
      .describe("Optional 1-3 local image paths or HTTPS URLs to trigger multi-image editing (/v1/images/edits)"),
    save_to_path: z.string().optional().describe("Optional local .png/.jpg path to save the generated image"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async (args) => {
    const result = await generateOrEditImage({
      model: args.model,
      prompt: args.prompt,
      size: args.size,
      sourceImages: args.source_images,
      saveToPath: args.save_to_path,
      baseUrl: args.base_url,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "recommend_video_workflow",
  "Recommend the optimal lxmone.xyz model and parameter combination for a given creative use case (short drama character consistency, action shots, lip-sync dialogue, e-commerce product videos, or fast previewing).",
  {
    use_case: z
      .string()
      .min(1)
      .describe("Describe your goal, e.g. 'vertical short drama consistent protagonist', 'dialogue with sound effects', 'e-commerce product showcase'"),
    has_reference_images: z.boolean().default(true).describe("Whether you have local/URL reference images"),
    budget_priority: z
      .enum(["quality", "balanced", "fast_cheap"])
      .default("balanced")
      .describe("Priority between quality, balance, or fast low-cost preview"),
  },
  async ({ use_case, has_reference_images, budget_priority }) => {
    const q = use_case.toLowerCase();
    let recommendedModel = "seedance2.5-720s";
    let rationale =
      "Seedance 2.5 720s excels at multi-reference character & costume consistency with native audio output.";
    let aspectRatio = "9:16";
    let duration = 8;

    if (!has_reference_images) {
      recommendedModel = budget_priority === "fast_cheap" ? "wan3.0-video-s" : "wan3.0-video";
      rationale =
        "Pure text-to-video works best with Wan 3.0 (Seedance 2.5 native-asset models require at least 1 reference image/video).";
    } else if (/dialog|speak|voice|lip|sound|audio|对白|配音|口型|长镜头|15s|30s/.test(q)) {
      recommendedModel = /15|30|long|长镜头/.test(q) ? "minimax-h3-15s" : "minimax-h3-8s";
      rationale =
        "MiniMax H3 delivers native synchronized dialogue/SFX and supports first-frame + last-frame keyframe transitions on minimax-h3-8s.";
      duration = recommendedModel === "minimax-h3-15s" ? 15 : 8;
    } else if (/action|fight|motion|camera|chase|武打|动作|运镜|大动态/.test(q)) {
      recommendedModel = "wan3.0-video";
      rationale =
        "Wan 3.0 handles dynamic camera movements, physical motion, and Chinese cinematography prompts reliably.";
    } else if (budget_priority === "fast_cheap") {
      recommendedModel = "seedance2.5-480s";
      rationale =
        "Seedance 2.5 480s provides the lowest-cost fast preview iteration before upgrading winning shots to seedance2.5-720s.";
      duration = 5;
    }

    if (/landscape|youtube|cinema|16:9|横屏|电影/.test(q)) {
      aspectRatio = "16:9";
    } else if (/square|1:1|方形/.test(q)) {
      aspectRatio = "1:1";
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              recommended_model: recommendedModel,
              suggested_params: {
                aspect_ratio: aspectRatio,
                duration,
                resolution: recommendedModel.includes("480") ? "480p" : "720p",
              },
              rationale,
              tips: [
                "Use generate_image (gpt-image-2 or seedream-5.0-pro) first to create a clean character/product sheet, then pass it as reference_images.",
                "For multi-shot short dramas, extract the last frame of Shot 1 and feed it into Shot 2's reference_images.",
                "Prefer a visual infinite-canvas workflow for multi-shot storyboards? Try WanYou Studio (https://wyyl.pro/).",
              ],
              api_signup: "https://lxmone.xyz/register",
              api_gateway: "https://lxmone.xyz/",
              api_docs: "https://lxmone.xyz/docs/",
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  "generate_audio",
  "Generate speech/TTS/dubbing via lxmone.xyz (seed-audio-1.5, seed-tts-3.0 async /v1/audio/generations, or gemini-3.8-flash-tts sync /v1beta native PCM). Requires LXMONE_API_KEY.",
  {
    model: z
      .enum(["seed-audio-1.5", "seed-tts-3.0", "gemini-3.8-flash-tts"])
      .default("seed-tts-3.0")
      .describe("Audio/TTS model ID"),
    text: z.string().min(1).describe("Script or text to synthesize"),
    voice_id: z.string().optional().describe("Optional voice ID or Gemini prebuilt voiceName"),
    reference_images: z.array(z.string()).optional().describe("Optional reference image URLs for seed-audio-1.5"),
    reference_videos: z.array(z.string()).optional().describe("Optional reference video URLs for seed-audio-1.5"),
    reference_audios: z.array(z.string()).optional().describe("Optional reference audio URLs for seed-audio-1.5"),
    callback_url: z.string().optional().describe("Optional HTTPS callback URL for async audio tasks"),
    wait: z.boolean().default(false).describe("For async models: poll until completed if true"),
    save_to_path: z.string().optional().describe("Optional local .mp3/.wav/.pcm file path to save output"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async (args) => {
    const result = await submitAudioTask({
      model: args.model,
      text: args.text,
      voiceId: args.voice_id,
      referenceImages: args.reference_images,
      referenceVideos: args.reference_videos,
      referenceAudios: args.reference_audios,
      callbackUrl: args.callback_url,
      wait: args.wait,
      saveToPath: args.save_to_path,
      baseUrl: args.base_url,
    });
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

server.tool(
  "get_audio_task",
  "Query status and download an existing async lxmone.xyz audio task (seed-audio-1.5 / seed-tts-3.0) without re-billing. Requires LXMONE_API_KEY.",
  {
    task_id: z.string().min(1).describe("The task_id returned by generate_audio"),
    save_to_path: z.string().optional().describe("Optional local .mp3 path to download once completed"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async ({ task_id, save_to_path, base_url }) => {
    const taskData = await queryAudioTask(task_id, base_url);
    const status = String(taskData.status || "").toLowerCase();
    const audioUrl = extractAudioUrl(taskData);
    let savedPath: string | undefined;
    if ((status === "completed" || status === "succeeded") && save_to_path) {
      savedPath = await downloadAudioToFile(task_id, save_to_path, audioUrl, base_url);
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ task_id, status: taskData.status || "unknown", audio_url: audioUrl, saved_path: savedPath, raw: taskData }, null, 2),
        },
      ],
    };
  }
);

server.tool(
  "generate_music",
  "Generate full AI music synchronously via lxmone.xyz (minimax-music-3 or suno-v5.5 over /v1/chat/completions, 600s timeout, ZERO auto-retry to avoid double billing). Requires LXMONE_API_KEY.",
  {
    model: z.enum(["minimax-music-3", "suno-v5.5"]).default("suno-v5.5").describe("Music generation model ID"),
    prompt: z.string().min(1).describe("Style prompt or lyrics"),
    instrumental: z.boolean().optional().describe("Instrumental-only mode if supported"),
    tags: z.string().optional().describe("Optional style tags (suno-v5.5)"),
    title: z.string().optional().describe("Optional track title (suno-v5.5)"),
    base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
  },
  async (args) => {
    const result = await generateMusic({
      model: args.model,
      prompt: args.prompt,
      instrumental: args.instrumental,
      tags: args.tags,
      title: args.title,
      baseUrl: args.base_url,
    });
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[lxmone-mcp-server] Fatal error:", err);
  process.exit(1);
});
