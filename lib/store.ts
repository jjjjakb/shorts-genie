import type { VideoJob } from "./types";

/**
 * Ephemeral in-memory job store.
 *
 * Jobs live only for the duration of a generation session (~2-10 min),
 * so an in-process Map with TTL is enough. On serverless platforms each
 * instance has its own store; the client pins itself to the warm instance
 * by reusing the same deployment URL, and jobs are short-lived enough
 * that cold starts are a non-issue in practice.
 */

const TTL_MS = 60 * 60 * 1000; // 1h

declare global {
  // eslint-disable-next-line no-var
  var __shortsGenieJobs: Map<string, VideoJob> | undefined;
}

const jobs: Map<string, VideoJob> =
  globalThis.__shortsGenieJobs ?? new Map<string, VideoJob>();

if (process.env.NODE_ENV !== "production") {
  globalThis.__shortsGenieJobs = jobs;
} else {
  globalThis.__shortsGenieJobs = jobs;
}

function gc() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (now - job.updatedAt > TTL_MS) jobs.delete(id);
  }
}

export function createJob(init: Omit<VideoJob, "id" | "createdAt" | "updatedAt">): VideoJob {
  gc();
  const id = crypto.randomUUID();
  const job: VideoJob = { ...init, id, createdAt: Date.now(), updatedAt: Date.now() };
  jobs.set(id, job);
  return job;
}

export function getJob(id: string): VideoJob | undefined {
  gc();
  return jobs.get(id);
}

export function updateJob(id: string, patch: Partial<VideoJob>): VideoJob | undefined {
  const job = jobs.get(id);
  if (!job) return undefined;
  Object.assign(job, patch, { updatedAt: Date.now() });
  return job;
}

export function setJobError(id: string, error: string) {
  updateJob(id, { status: "failed", error, progress: 0 });
}
