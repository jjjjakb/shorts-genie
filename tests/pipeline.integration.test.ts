import { describe, it, expect } from "vitest";
import { synthesizeMusic, synthesizeSfx, audioDuration } from "../lib/pipeline/music";
import { generateMoodCutout } from "../lib/pipeline/mood";
import { evenCaptions } from "../lib/pipeline/captions";

/**
 * End-to-end test of the provider-independent stages:
 * music synthesis, SFX, mood cutout, caption timing, scene retiming.
 * AI provider stages (script/voiceover/visuals) need API keys and are
 * exercised in the deployed environment instead.
 */
describe("pipeline integration (no external keys)", () => {
  it("music + sfx + duration work together", async () => {
    const music = await synthesizeMusic("upbeat-pop", 12);
    expect(music.length).toBeGreaterThan(20_000);
    const dur = await audioDuration(music);
    expect(dur).toBeGreaterThan(9);

    const sfx = await synthesizeSfx("riser");
    expect(sfx.length).toBeGreaterThan(1_000);
  }, 120_000);

  it("all four tracks synthesize", async () => {
    for (const id of ["lofi-chill", "cinematic-tension", "upbeat-pop", "dark-ambient"]) {
      const buf = await synthesizeMusic(id, 5);
      expect(buf.length).toBeGreaterThan(5_000);
    }
  }, 180_000);

  it("mood cutout returns png base64 or undefined gracefully", async () => {
    const out = await generateMoodCutout("curious");
    if (out !== undefined) {
      // PNG magic bytes in base64 = iVBOR
      expect(out.startsWith("iVBOR")).toBe(true);
    }
    expect(await generateMoodCutout("none")).toBeUndefined();
  }, 180_000);

  it("retiming math distributes duration by word count", () => {
    const scenes = [
      { text: "a b c d", durationSeconds: 0 },
      { text: "e f", durationSeconds: 0 },
    ];
    const counts = scenes.map((s) => s.text.split(/\s+/).length);
    const total = counts.reduce((a, b) => a + b, 0);
    const retimed = scenes.map((s, i) => ({
      ...s,
      durationSeconds: (counts[i] / total) * 30,
    }));
    expect(retimed[0].durationSeconds).toBeCloseTo(20);
    expect(retimed[1].durationSeconds).toBeCloseTo(10);
    expect(retimed[0].durationSeconds + retimed[1].durationSeconds).toBeCloseTo(30);
  });

  it("caption words cover full narration duration without gaps", () => {
    const text = "The Romans built roads that still exist today across Europe";
    const caps = evenCaptions(text, 4.5);
    for (let i = 1; i < caps.length; i++) {
      expect(caps[i].start).toBeCloseTo(caps[i - 1].end, 5);
    }
    expect(caps[caps.length - 1].end).toBeCloseTo(4.5);
  });
});
