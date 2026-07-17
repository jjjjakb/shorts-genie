import { generateImage } from "ai";
import { replicate } from "@ai-sdk/replicate";
import { openai } from "@ai-sdk/openai";
import type { ImageModel } from "ai";
import type { SceneData } from "../types";

/**
 * Generates one vertical (9:16) background image per scene.
 *
 * Provider precedence:
 *  1. Vercel AI Gateway (AI_GATEWAY_API_KEY) — one key for everything on Vercel
 *  2. Replicate (REPLICATE_API_TOKEN) — FLUX.2-dev / schnell
 *  3. OpenAI (OPENAI_API_KEY) — gpt-image-1
 * Images are generated sequentially with small concurrency to respect rate limits.
 */
export async function generateVisuals(scenes: SceneData[]): Promise<void> {
  const provider = pickProvider();

  // small concurrency pool of 2
  const queue = [...scenes];
  const workers = Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const scene = queue.shift();
      if (!scene) break;
      const prompt = `${scene.imagePrompt}. Vertical 9:16 composition, no text, no watermark, high detail.`;
      try {
        const { image } = await generateImage({
          model: provider.model,
          prompt,
          aspectRatio: "9:16",
        } as Parameters<typeof generateImage>[0]);
        scene.imageBase64 = image.base64;
      } catch (err) {
        console.error("[visuals] scene image failed, retrying once", err);
        try {
          const { image } = await generateImage({
            model: provider.fallback ?? provider.model,
            prompt,
            aspectRatio: "9:16",
          } as Parameters<typeof generateImage>[0]);
          scene.imageBase64 = image.base64;
        } catch (err2) {
          console.error("[visuals] retry failed", err2);
          // leave undefined — the renderer will synthesize a gradient fallback
        }
      }
    }
  });
  await Promise.all(workers);
}

function pickProvider(): { model: ImageModel; fallback?: ImageModel } {
  if (process.env.AI_GATEWAY_API_KEY && !process.env.REPLICATE_API_TOKEN) {
    // Gateway strings route through Vercel AI Gateway
    return {
      model: "google/imagen-4.0-fast-generate-001" as unknown as ImageModel,
      fallback: "openai/gpt-image-1" as unknown as ImageModel,
    };
  }
  if (process.env.REPLICATE_API_TOKEN) {
    return {
      model: replicate.image("black-forest-labs/flux-schnell"),
      fallback: replicate.image("bytedance/sdxl-lightning-4step"),
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return { model: openai.image("gpt-image-1") };
  }
  // last resort: gateway string — will surface a clear auth error if unset
  return { model: "openai/gpt-image-1" as unknown as ImageModel };
}
