import { describe, it, expect } from "vitest";
import { synthesizeMusic, synthesizeSfx, audioDuration } from "../lib/pipeline/music";

describe("music synthesis (integration)", () => {
  it("synthesizes a non-empty mp3 of roughly requested length", async () => {
    const buf = await synthesizeMusic("cinematic-tension", 8);
    expect(buf.length).toBeGreaterThan(10_000);
    const dur = await audioDuration(buf);
    expect(dur).toBeGreaterThan(7);
    expect(dur).toBeLessThan(14);
  }, 90_000);

  it("synthesizes riser sfx", async () => {
    const buf = await synthesizeSfx("riser");
    expect(buf.length).toBeGreaterThan(1_000);
  }, 60_000);
});
