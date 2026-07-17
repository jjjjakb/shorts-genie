import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";
import type { GenerateRequest, ScriptData } from "../types";

const sceneSchema = z.object({
  text: z
    .string()
    .describe("The exact narration sentence(s) spoken during this scene."),
  imagePrompt: z
    .string()
    .describe(
      "A vivid, detailed text-to-image prompt for this scene's background visual. Vertical 9:16 composition. NO text/words/letters in the image.",
    ),
  camera: z
    .enum(["zoom-in", "zoom-out", "pan-left", "pan-right"])
    .describe("Slow cinematic camera move for the still image."),
  mood: z
    .string()
    .describe("One of: curious, shocked, mind-blown, thinking, laughing, angry, clapping"),
});

const scriptSchema = z.object({
  title: z.string().describe("Catchy video title, max 60 chars"),
  hook: z
    .string()
    .describe("The first spoken line — a pattern-interrupt hook that creates an open loop."),
  narration: z.string().describe("The full voiceover narration, hook first, CTA last."),
  scenes: z.array(sceneSchema).min(4).max(12),
  cta: z.string().describe("Closing call-to-action line, e.g. follow for more."),
  hashtags: z.array(z.string()).min(3).max(8),
  description: z.string().describe("SEO caption for the platform post, max 150 chars."),
});

const STYLE_PROMPTS: Record<string, string> = {
  cinematic:
    "cinematic photo, dramatic rim lighting, film still, shallow depth of field, anamorphic, moody color grade",
  documentary:
    "documentary photography, natural light, photojournalistic, high detail, National Geographic style",
  "dark-academia":
    "dark academia oil painting, chiaroscuro lighting, baroque composition, rich texture, museum quality",
  anime: "anime key visual, Makoto Shinkai style, vibrant, detailed background art, dramatic sky",
  "3d-render": "stylized 3D render, octane, soft studio lighting, high detail, Pixar-like quality",
  comic: "graphic novel illustration, bold ink lines, halftone shading, dramatic panel composition",
};

/**
 * Script model: direct OpenAI when OPENAI_API_KEY is set, otherwise a
 * gateway string routed through Vercel AI Gateway (AI_GATEWAY_API_KEY).
 */
export function scriptModel() {
  return process.env.OPENAI_API_KEY
    ? openai("gpt-4o-mini")
    : ("openai/gpt-4o-mini" as unknown as ReturnType<typeof openai>);
}

export async function generateScript(req: GenerateRequest): Promise<ScriptData> {
  const words = Math.round((req.durationTarget * 2.3) / 1) * 1; // ~2.3 wps energetic
  const sceneCount = Math.max(4, Math.min(12, Math.round(req.durationTarget / 6)));

  const { object } = await generateObject({
    model: scriptModel(),
    schema: scriptSchema,
    prompt: `You are a world-class short-form video scriptwriter (YouTube Shorts / TikTok / Reels) specialized in viral, high-retention faceless content.

Write a script for a vertical short video in the niche: "${req.niche}".

STRICT RULES:
- Total narration length: ~${words} words (≈${req.durationTarget}s at an energetic 2.3 words/sec pace).
- Structure: HOOK (0-3s, pattern interrupt + open loop — NEVER start with "Did you know"), then 3-6 beats of rising curiosity with one concrete surprising fact/number per beat, a payoff twist, then a short CTA.
- One idea per sentence. Short punchy sentences. Conversational, spoken-word tone. No fluff, no "in this video".
- Retention tricks: open loops ("but that's not even the crazy part"), curiosity gaps, specific numbers, pattern interrupts.
- Split the narration into exactly ${sceneCount} scenes, each 8-20 words of narration.
- For each scene write a detailed image prompt in this visual style: ${STYLE_PROMPTS[req.style] ?? STYLE_PROMPTS.cinematic}. Vertical composition, subject fills frame, no text in image, historically/thematically accurate to the narration.
- Camera moves should vary between scenes.
- Pick a reaction mood per scene for an emoji mascot overlay.
- Facts must be TRUE and verifiable. If unsure, use widely accepted information.

Return JSON matching the schema.`,
  });

  const perScene = req.durationTarget / object.scenes.length;
  return {
    ...object,
    estimatedDuration: req.durationTarget,
    scenes: object.scenes.map((s) => ({ ...s, durationSeconds: perScene })),
  };
}
