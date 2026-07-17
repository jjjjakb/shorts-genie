import { describe, it, expect } from "vitest";
import { evenCaptions, estimateDuration } from "../lib/pipeline/captions";
import { getTrack, TRACKS } from "../lib/pipeline/music";
import { DEFAULT_CAPTION_STYLE, PIPELINE_STEPS } from "../lib/types";

describe("captions", () => {
  it("distributes words evenly across duration", () => {
    const caps = evenCaptions("one two three four", 4);
    expect(caps).toHaveLength(4);
    expect(caps[0]).toEqual({ word: "one", start: 0, end: 1 });
    expect(caps[3].end).toBe(4);
  });

  it("estimates duration from word count", () => {
    const d = estimateDuration("a ".repeat(23)); // 23 words @2.3wps = 10s
    expect(d).toBeCloseTo(10, 0);
  });

  it("enforces minimum duration", () => {
    expect(estimateDuration("hi")).toBe(5);
  });
});

describe("music tracks", () => {
  it("resolves known track ids", () => {
    expect(getTrack("lofi-chill").bpm).toBeGreaterThan(0);
  });
  it("falls back to first track for unknown ids", () => {
    expect(getTrack("does-not-exist").id).toBe(TRACKS[0].id);
  });
});

describe("pipeline constants", () => {
  it("has sane defaults", () => {
    expect(DEFAULT_CAPTION_STYLE.colors.length).toBeGreaterThan(1);
    expect(PIPELINE_STEPS[0]).toBe("script");
    expect(PIPELINE_STEPS).toContain("visuals");
  });
});
