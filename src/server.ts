import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  DEFAULT_BASE_URL,
  assertSafePublicUrl,
  downloadAudioToFile,
  downloadVideoToFile,
  extractAudioUrl,
  extractVideoUrl,
  fetchModelCatalog,
  fetchModelPricing,
  generateMusic,
  generateOrEditImage,
  queryAudioTask,
  queryVideoTask,
  submitAudioTask,
  submitVideoTask,
} from "./client.js";

export interface CreateLxmoneServerOptions {
  mode: "stdio" | "remote";
  apiKey?: string;
  fixedBaseUrl?: string;
}

const REMOTE_AUTH_ERROR_MESSAGE =
  "Authentication required: pass your lxmone.xyz API key via HTTP header `Authorization: Bearer sk-...` (or `X-API-Key: sk-...`) to call billable generation or task query tools. " +
  "Get a pay-as-you-go API key at https://lxmone.xyz/register (Home: https://lxmone.xyz/ · Docs: https://lxmone.xyz/docs/). " +
  "Read-only tools (list_multimodal_models, get_model_pricing, recommend_video_workflow) work without an API key.";

const REMOTE_SAVE_NOTE =
  "save_to_path is disabled on the hosted remote MCP server; download the generated media directly from the returned URL.";

function toolError(message: string) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: message }],
  };
}

function formatError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return `Upstream request timed out: ${err.message}`;
    }
    return err.message;
  }
  return String(err);
}

export function createLxmoneServer(options: CreateLxmoneServerOptions): McpServer {
  const isRemote = options.mode === "remote";
  const remoteApiKey = (options.apiKey || "").trim();
  const lockedBaseUrl = options.fixedBaseUrl || DEFAULT_BASE_URL;

  const effectiveBaseUrl = (argBaseUrl?: string): string | undefined =>
    isRemote ? lockedBaseUrl : argBaseUrl;

  const requireAuthKey = (): { ok: true; key: string | undefined } | { ok: false; response: ReturnType<typeof toolError> } => {
    if (!isRemote) return { ok: true, key: remoteApiKey || undefined };
    if (!remoteApiKey) {
      return { ok: false, response: toolError(REMOTE_AUTH_ERROR_MESSAGE) };
    }
    return { ok: true, key: remoteApiKey };
  };

  const server = new McpServer({
    name: "lxmone-mcp-server",
    version: "0.3.1",
  });

  server.registerTool(
    "list_multimodal_models",
    {
      title: "List Live Multimodal Models",
      description:
        "Discover currently online AI video, image, audio, and LLM model IDs and technical capabilities (resolutions, duration ranges, protocols) from lxmone.xyz. No API key required. Use this for model availability and parameter capabilities; use get_model_pricing for USD costs.",
      inputSchema: {
        purpose: z
          .enum(["video", "image", "audio", "language", "all"])
          .default("video")
          .describe("Filter live models by modality: video, image, audio, language, or all"),
        family: z
          .string()
          .optional()
          .describe(
            "Optional substring filter on model name/family, e.g. 'seedance', 'wan', 'minimax', 'kling', 'pixverse', 'happywan', 'seedream', 'gpt-image'"
          ),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ purpose, family, base_url }) => {
      try {
        let models = await fetchModelCatalog(effectiveBaseUrl(base_url), !isRemote);
        if (purpose !== "all") {
          models = models.filter((m) => m.purpose === purpose);
        }
        if (family && family.trim()) {
          const needle = family.trim().toLowerCase();
          models = models.filter(
            (m) =>
              m.name.toLowerCase().includes(needle) ||
              (m.family || "").toLowerCase().includes(needle) ||
              (m.description_en || m.description || "").toLowerCase().includes(needle)
          );
        }

        const summary = models.map((m) => ({
          name: m.name,
          purpose: m.purpose,
          family: m.family || "",
          protocol_id: m.protocol_id || "",
          resolutions: m.capabilities?.resolutions || [],
          duration_range: m.capabilities?.fixed_seconds?.length
            ? `${m.capabilities.fixed_seconds.join("/")}s`
            : m.capabilities?.min_seconds || m.capabilities?.max_seconds
              ? `${m.capabilities.min_seconds ?? ""}-${m.capabilities.max_seconds ?? ""}s`
              : "",
          description: m.description_en || m.description || "",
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
      } catch (err) {
        return toolError(`Failed to fetch model catalog: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "get_model_pricing",
    {
      title: "Get Live USD Model Pricing",
      description:
        "Retrieve live pay-as-you-go USD pricing (per-second, flat per-clip, per-image, or per-1M tokens) for models on lxmone.xyz. No API key required. Use this before generating media to compare costs across Seedance 2.5/2.6, Wan 3.0, MiniMax H3, Kling 4.5, PixVerse v7, HappyWan, Seedream 5.5, and GPT-Image-2.6.",
      inputSchema: {
        purpose: z
          .enum(["video", "image", "audio", "language", "all"])
          .default("video")
          .describe("Filter pricing by modality: video, image, audio, language, or all"),
        family: z
          .string()
          .optional()
          .describe(
            "Optional substring filter on model name or vendor, e.g. 'seedance', 'wan', 'minimax', 'kling', 'pixverse', 'seedream', 'gpt-image'"
          ),
        model: z.string().optional().describe("Optional exact model ID to fetch pricing for a single model"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ purpose, family, model, base_url }) => {
      try {
        let items = await fetchModelPricing(effectiveBaseUrl(base_url), !isRemote);
        if (model && model.trim()) {
          const exact = model.trim().toLowerCase();
          items = items.filter((m) => m.name.toLowerCase() === exact);
        } else {
          if (purpose !== "all") {
            items = items.filter((m) => m.purposes.includes(purpose));
          }
          if (family && family.trim()) {
            const needle = family.trim().toLowerCase();
            items = items.filter(
              (m) =>
                m.name.toLowerCase().includes(needle) ||
                m.vendor.toLowerCase().includes(needle) ||
                m.description.toLowerCase().includes(needle)
            );
          }
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  source: "https://lxmone.xyz/model-plaza",
                  currency: "USD",
                  pay_as_you_go: true,
                  no_monthly_fee: true,
                  count: items.length,
                  models: items,
                  docs: "https://lxmone.xyz/docs/",
                  signup: "https://lxmone.xyz/register",
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        return toolError(`Failed to fetch model pricing: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "generate_video",
    {
      title: "Generate AI Video Task",
      description:
        "Submit a billable async AI video generation job to lxmone.xyz (Seedance 2.5/2.6, Wan 3.0, MiniMax H3, Kling 4.5 Preview, PixVerse v7, HappyWan, Grok Imagine 1.5). Automatically adapts Protocol A (/v1/videos) vs Protocol B (/v1/videos/generations), base64-encodes local reference images where supported (stdio mode), and injects Seedance 2.5 @image1 tags. Requires API key. Prefer wait=false and poll via get_video_task.",
      inputSchema: {
        model: z
          .string()
          .default("seedance2.5-720s")
          .describe(
            "Live video model ID from list_multimodal_models (e.g. seedance-2.6, seedance-2.6-flash, seedance-2.6-t, seedance2.5-720s, seedance2.5h, wan3.0-video, wan3.0-fixed, minimax-h3-8s, kling-4.5-preview, pixverse-v7, happywan)"
          ),
        prompt: z.string().min(1).describe("Detailed scene, subject action, camera motion, and lighting prompt"),
        duration: z.number().int().min(1).max(60).default(8).describe("Target clip duration in seconds (1-60 depending on model)"),
        aspect_ratio: z
          .enum(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"])
          .default("9:16")
          .describe("Output video aspect ratio"),
        resolution: z
          .enum(["360p", "480p", "720p", "1080p", "2K", "4K"])
          .default("720p")
          .describe("Target output resolution supported by the selected model"),
        reference_images: z
          .array(z.string())
          .optional()
          .describe("Optional local image paths (stdio mode) or public HTTPS image URLs / base64 data URIs"),
        reference_videos: z.array(z.string()).optional().describe("Optional public HTTPS reference video URLs"),
        reference_audios: z.array(z.string()).optional().describe("Optional public HTTPS reference audio URLs"),
        last_frame_image: z
          .string()
          .optional()
          .describe("Optional end-frame image path or URL (supported by minimax-h3-8s first/last frame transition)"),
        wait: z
          .boolean()
          .default(false)
          .describe("If false (recommended for responsive MCP calls), returns task_id immediately; if true, polls until finished"),
        save_to_path: z
          .string()
          .optional()
          .describe("Optional local .mp4 file path to save the completed video when wait=true (stdio mode only)"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      const auth = requireAuthKey();
      if (!auth.ok) return auth.response;
      try {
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
          maxWaitSec: isRemote ? 60 : undefined,
          saveToPath: isRemote ? undefined : args.save_to_path,
          baseUrl: effectiveBaseUrl(args.base_url),
          apiKey: auth.key,
          allowLocalFiles: !isRemote,
        });
        if (isRemote && args.save_to_path) {
          result.remote_note = REMOTE_SAVE_NOTE;
        }
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return toolError(`generate_video failed: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "get_video_task",
    {
      title: "Query & Download Video Task",
      description:
        "Poll the status and retrieve the output video URL of an existing lxmone.xyz video task by task_id without re-submitting or double-billing. Optionally downloads the finished MP4 to save_to_path (stdio mode). Requires API key.",
      inputSchema: {
        task_id: z.string().min(1).describe("The task_id returned by generate_video"),
        save_to_path: z.string().optional().describe("Optional local .mp4 path to download the video once completed (stdio mode only)"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ task_id, save_to_path, base_url }) => {
      const auth = requireAuthKey();
      if (!auth.ok) return auth.response;
      try {
        const base = effectiveBaseUrl(base_url);
        const taskData = await queryVideoTask(task_id, base, auth.key);
        const status = String(taskData.status || "").toLowerCase();
        const videoUrl = extractVideoUrl(taskData);
        let savedPath: string | undefined;

        if (!isRemote && (status === "completed" || status === "succeeded") && save_to_path) {
          savedPath = await downloadVideoToFile(task_id, save_to_path, videoUrl, base, auth.key);
        }

        const out: Record<string, unknown> = {
          task_id,
          status: taskData.status || "unknown",
          progress: taskData.progress,
          video_url: videoUrl,
          saved_path: savedPath,
          raw: taskData,
        };
        if (isRemote && save_to_path) {
          out.remote_note = REMOTE_SAVE_NOTE;
        }

        return {
          content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        };
      } catch (err) {
        return toolError(`get_video_task failed: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "generate_image",
    {
      title: "Generate or Edit AI Image",
      description:
        "Generate a new image (/v1/images/generations) or fuse/edit reference source images (/v1/images/edits) using GPT-Image-2.6, Seedream 5.5, Nano Banana 3, or Midjourney v8.2 on lxmone.xyz. Requires API key.",
      inputSchema: {
        model: z
          .string()
          .default("gpt-image-2.6")
          .describe("Live image model ID (e.g. gpt-image-2.6, gpt-image-2.6-flare, seedream-5.5, nano-banana-3, Midjourney-v8.2)"),
        prompt: z.string().min(1).describe("Image generation or multi-image editing instruction"),
        size: z.string().default("1024x1024").describe("Target output dimensions, e.g. 1024x1024, 1536x1024, 1024x1536"),
        source_images: z
          .array(z.string())
          .optional()
          .describe("Optional local image paths (stdio mode) or public HTTPS URLs to trigger reference-guided editing (/v1/images/edits)"),
        save_to_path: z.string().optional().describe("Optional local .png/.jpg file path to save the generated image (stdio mode only)"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      const auth = requireAuthKey();
      if (!auth.ok) return auth.response;
      try {
        const result = await generateOrEditImage({
          model: args.model,
          prompt: args.prompt,
          size: args.size,
          sourceImages: args.source_images,
          saveToPath: isRemote ? undefined : args.save_to_path,
          baseUrl: effectiveBaseUrl(args.base_url),
          apiKey: auth.key,
          allowLocalFiles: !isRemote,
        });
        if (isRemote && args.save_to_path) {
          result.remote_note = REMOTE_SAVE_NOTE;
        }
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return toolError(`generate_image failed: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "recommend_video_workflow",
    {
      title: "Recommend Video Model & Parameters",
      description:
        "Get a deterministic offline recommendation for the best lxmone.xyz video model and parameter preset given a creative goal (short drama consistency, 30s-60s long single takes, dialogue/SFX, dynamic action, or low-cost preview). No API key required.",
      inputSchema: {
        use_case: z
          .string()
          .min(1)
          .describe(
            "Creative goal, e.g. 'vertical short drama consistent protagonist', 'dialogue with sound effects', '45s long single take', 'e-commerce product showcase'"
          ),
        has_reference_images: z.boolean().default(true).describe("Whether you will pass local/URL reference images"),
        budget_priority: z
          .enum(["quality", "balanced", "fast_cheap"])
          .default("balanced")
          .describe("Trade-off between highest quality, balanced value, or lowest-cost preview"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ use_case, has_reference_images, budget_priority }) => {
      const q = use_case.toLowerCase();
      let recommendedModel = "seedance2.5-720s";
      let rationale =
        "Seedance 2.5 720s excels at multi-reference character & costume consistency with native audio output.";
      let aspectRatio = "9:16";
      let duration = 8;

      if (!has_reference_images) {
        recommendedModel = budget_priority === "fast_cheap" ? "minimax-h3-8s" : "wan3.0-video";
        rationale =
          recommendedModel === "minimax-h3-8s"
            ? "MiniMax H3 8s offers flat-rate low-cost text-to-video with native audio."
            : "Pure text-to-video works best with Wan 3.0 (Seedance 2.5 native-asset models require at least 1 reference image/video).";
      } else if (/60s|45s|long.?take|single.?take|长镜|一镜到底/.test(q)) {
        recommendedModel = /60s/.test(q) ? "pixverse-v7" : "happywan-prime-fixed";
        rationale =
          recommendedModel === "pixverse-v7"
            ? "PixVerse v7 supports up to 60s continuous generation up to 2K with native audio."
            : "HappyWan Prime Fixed provides flat-rate 4-45s long-take video generation with broad multi-reference support.";
        duration = 30;
      } else if (/dialog|speak|voice|lip|sound|audio|对白|配音|口型|15s|30s/.test(q)) {
        recommendedModel = /30/.test(q) ? "minimax-h3-30s" : /15/.test(q) ? "minimax-h3-15s" : "minimax-h3-8s";
        rationale =
          "MiniMax H3 delivers native synchronized dialogue/SFX at ultra-low flat rates and supports first_frame + last_frame transitions on minimax-h3-8s.";
        duration = recommendedModel === "minimax-h3-30s" ? 30 : recommendedModel === "minimax-h3-15s" ? 15 : 8;
      } else if (/action|fight|motion|camera|chase|武打|动作|运镜|大动态/.test(q)) {
        recommendedModel = budget_priority === "quality" ? "wan3.0-fixed" : "wan3.0-video";
        rationale =
          "Wan 3.0 handles dynamic camera movements, physical motion, and photorealistic portraits reliably (use wan3.0-fixed for 15-30s flat-rate predictability).";
      } else if (/4k|ultra.?hd/.test(q) || budget_priority === "quality") {
        recommendedModel = "seedance-2.6";
        rationale =
          "Seedance 2.6 delivers native audio-video up to 4K ($0.1214/sec) and 5-30s duration with up to 50 multimodal reference assets (30 images / 10 videos / 10 audios).";
      } else if (budget_priority === "fast_cheap") {
        recommendedModel = "seedance-2.6-flash";
        rationale =
          "Seedance 2.6 Flash offers fast 4-30s iteration from $0.0398/sec (480p) before upgrading winning shots to seedance-2.6 (4K) or seedance-2.6-t ($1.4339 flat up to 30s).";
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
                  "Use generate_image (gpt-image-2.6 or seedream-5.5) first to create a clean character/product sheet, then pass it as reference_images.",
                  "Call get_model_pricing to verify exact live USD rates before running batch jobs.",
                  "For multi-shot short dramas, extract the last frame of Shot 1 and feed it into Shot 2's reference_images.",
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

  server.registerTool(
    "generate_audio",
    {
      title: "Generate Speech, Dubbing & TTS",
      description:
        "Synthesize speech, voiceovers, or multimodal dubbing via lxmone.xyz using seed-tts-3.0, seed-audio-1.5 (async /v1/audio/generations), or gemini-3.8-flash-tts (sync /v1beta native PCM auto-wrapped to WAV when saving .wav in stdio mode). Requires API key.",
      inputSchema: {
        model: z
          .enum(["seed-audio-1.5", "seed-tts-3.0", "gemini-3.8-flash-tts"])
          .default("seed-tts-3.0")
          .describe("Live audio/TTS model ID"),
        text: z.string().min(1).describe("Script or dialogue text to synthesize"),
        voice_id: z
          .string()
          .optional()
          .describe(
            "Preset numeric voice_id for seed-tts-3.0 / seed-audio-1.5 (defaults to '7595864320450236969' Calm Narrator Pro; query GET /v1/audio/voices?model=seed-tts-3.0 for all options), or Gemini prebuilt voiceName (e.g. 'Kore')"
          ),
        reference_images: z.array(z.string()).optional().describe("Optional public HTTPS reference image URLs for seed-audio-1.5"),
        reference_videos: z.array(z.string()).optional().describe("Optional public HTTPS reference video URLs for seed-audio-1.5"),
        reference_audios: z.array(z.string()).optional().describe("Optional public HTTPS reference audio URLs for seed-audio-1.5"),
        callback_url: z.string().optional().describe("Optional HTTPS callback URL (ignored by seed-tts-3.0 / seed-audio-1.5)"),
        wait: z.boolean().default(false).describe("For async models: poll until completed if true"),
        save_to_path: z.string().optional().describe("Optional local .mp3/.wav/.pcm file path to save output (stdio mode only)"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      const auth = requireAuthKey();
      if (!auth.ok) return auth.response;
      try {
        if (isRemote) {
          for (const u of [
            ...(args.reference_images || []),
            ...(args.reference_videos || []),
            ...(args.reference_audios || []),
            args.callback_url || "",
          ]) {
            if (u) assertSafePublicUrl(u);
          }
        }
        const result = await submitAudioTask({
          model: args.model,
          text: args.text,
          voiceId: args.voice_id,
          referenceImages: args.reference_images,
          referenceVideos: args.reference_videos,
          referenceAudios: args.reference_audios,
          callbackUrl: args.callback_url,
          wait: args.wait,
          maxWaitSec: isRemote ? 60 : undefined,
          saveToPath: isRemote ? undefined : args.save_to_path,
          baseUrl: effectiveBaseUrl(args.base_url),
          apiKey: auth.key,
          allowLocalFiles: !isRemote,
        });
        if (isRemote && args.save_to_path) {
          result.remote_note = REMOTE_SAVE_NOTE;
        }
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return toolError(`generate_audio failed: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "get_audio_task",
    {
      title: "Query & Download Audio Task",
      description:
        "Poll the status and download an existing async lxmone.xyz audio task (seed-audio-1.5 or seed-tts-3.0) by task_id without re-billing. Requires API key.",
      inputSchema: {
        task_id: z.string().min(1).describe("The task_id returned by generate_audio"),
        save_to_path: z.string().optional().describe("Optional local .mp3 path to download once completed (stdio mode only)"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ task_id, save_to_path, base_url }) => {
      const auth = requireAuthKey();
      if (!auth.ok) return auth.response;
      try {
        const base = effectiveBaseUrl(base_url);
        const taskData = await queryAudioTask(task_id, base, auth.key);
        const status = String(taskData.status || "").toLowerCase();
        const audioUrl = extractAudioUrl(taskData);
        let savedPath: string | undefined;
        if (!isRemote && (status === "completed" || status === "succeeded") && save_to_path) {
          savedPath = await downloadAudioToFile(task_id, save_to_path, audioUrl, base, auth.key);
        }
        const out: Record<string, unknown> = {
          task_id,
          status: taskData.status || "unknown",
          audio_url: audioUrl,
          saved_path: savedPath,
          raw: taskData,
        };
        if (isRemote && save_to_path) {
          out.remote_note = REMOTE_SAVE_NOTE;
        }
        return {
          content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        };
      } catch (err) {
        return toolError(`get_audio_task failed: ${formatError(err)}`);
      }
    }
  );

  server.registerTool(
    "generate_music",
    {
      title: "Generate Full AI Music Track",
      description:
        "Generate full-length AI music tracks synchronously via lxmone.xyz using suno-v5.5 or minimax-music-3 (/v1/chat/completions, long timeout, zero automatic retry to prevent double billing). Requires API key.",
      inputSchema: {
        model: z.enum(["minimax-music-3", "suno-v5.5"]).default("suno-v5.5").describe("Live music generation model ID"),
        prompt: z.string().min(1).describe("Musical style prompt or song lyrics"),
        instrumental: z.boolean().optional().describe("Set true for instrumental-only tracks"),
        tags: z.string().optional().describe("Optional genre/mood tags (suno-v5.5)"),
        title: z.string().optional().describe("Optional track title (suno-v5.5)"),
        base_url: z.string().optional().describe(`Optional custom API base URL (default: ${DEFAULT_BASE_URL})`),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      const auth = requireAuthKey();
      if (!auth.ok) return auth.response;
      try {
        const result = await generateMusic({
          model: args.model,
          prompt: args.prompt,
          instrumental: args.instrumental,
          tags: args.tags,
          title: args.title,
          baseUrl: effectiveBaseUrl(args.base_url),
          apiKey: auth.key,
          timeoutMs: isRemote ? 300_000 : 600_000,
        });
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return toolError(`generate_music failed: ${formatError(err)}`);
      }
    }
  );

  return server;
}
