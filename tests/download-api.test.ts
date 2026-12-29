import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  return {
    createDownloadJob: vi.fn(),
    getDownloadJob: vi.fn(),
    getDownloadJobFile: vi.fn(),
    getDownloadJobItemFile: vi.fn(),
    cancelDownloadJob: vi.fn()
  };
});

vi.mock("../src/services/downloadJobService", () => ({
  createDownloadJob: mocks.createDownloadJob,
  getDownloadJob: mocks.getDownloadJob,
  getDownloadJobFile: mocks.getDownloadJobFile,
  getDownloadJobItemFile: mocks.getDownloadJobItemFile,
  cancelDownloadJob: mocks.cancelDownloadJob
}));

import { createApp } from "../src/app";

const app = createApp();

const queuedJob = {
  id: "job-123",
  status: "queued",
  message: "Queued",
  progress: {
    current: 0,
    total: 2,
    percent: 0,
    itemPercent: 0,
    stage: "queued"
  },
  items: [],
  successfulItems: 0,
  failedItems: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

describe("download api", () => {
  beforeEach(() => {
    mocks.createDownloadJob.mockReset();
    mocks.getDownloadJob.mockReset();
    mocks.getDownloadJobFile.mockReset();
    mocks.getDownloadJobItemFile.mockReset();
    mocks.cancelDownloadJob.mockReset();
  });

  afterEach(async () => {
    vi.clearAllMocks();
  });

  it("returns health status", async () => {
    const response = await request(app).get("/api/health").expect(200);

    expect(response.body).toEqual({ ok: true });
  });

  it("rejects non-youtube url", async () => {
    const response = await request(app)
      .post("/api/download")
      .field("urls", "https://example.com/video")
      .field("format", "mp3")
      .expect(400);

    expect(response.body.message).toContain("Only YouTube URLs are supported");
    expect(mocks.createDownloadJob).not.toHaveBeenCalled();
  });

  it("creates job with parsed urls and unique formats", async () => {
    mocks.createDownloadJob.mockReturnValue(queuedJob);

    const response = await request(app)
      .post("/api/download")
      .field("urls", "https://www.youtube.com/watch?v=dQw4w9WgXcQ\nhttps://youtu.be/aqz-KE-bpKQ")
      .field("format", "mp3")
      .field("format", "mp4")
      .field("format", "mp3")
      .expect(202);

    expect(response.body.id).toBe("job-123");
    expect(mocks.createDownloadJob).toHaveBeenCalledTimes(1);

    const input = mocks.createDownloadJob.mock.calls[0]?.[0];
    expect(input.formats).toEqual(["mp3", "mp4"]);
    expect(input.urls).toHaveLength(2);
    expect(input.urls[0]).toContain("youtube.com/watch");
    expect(input.urls[1]).toContain("youtu.be/");
  });

  it("returns job status by id", async () => {
    mocks.getDownloadJob.mockReturnValue({
      ...queuedJob,
      id: "job-status",
      status: "running",
      message: "running"
    });

    const response = await request(app).get("/api/download/job-status").expect(200);

    expect(response.body.id).toBe("job-status");
    expect(mocks.getDownloadJob).toHaveBeenCalledWith("job-status");
  });

  it("streams completed file", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ytdl-test-"));
    const filePath = path.join(tmpDir, "sample.mp3");
    await fs.writeFile(filePath, "binary-data");

    mocks.getDownloadJobFile.mockResolvedValue({
      filePath,
      downloadName: "sample.mp3"
    });

    const response = await request(app).get("/api/download/job-file/file").expect(200);

    expect(response.headers["content-disposition"]).toContain("sample.mp3");
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("streams completed files from a temporary root inside a hidden directory", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ytdl-hidden-test-"));
    const hiddenDir = path.join(tmpDir, ".cache", "job");
    const filePath = path.join(hiddenDir, "sample.mp3");
    await fs.mkdir(hiddenDir, { recursive: true });
    await fs.writeFile(filePath, "binary-data");
    mocks.getDownloadJobFile.mockResolvedValue({ filePath, downloadName: "sample.mp3" });
    mocks.getDownloadJobItemFile.mockReturnValue({ filePath, downloadName: "sample.mp3" });

    await request(app).get("/api/download/job-file/file").expect(200);
    await request(app).get("/api/download/job-file/items/item-1/file").expect(200);

    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("cancels active job", async () => {
    mocks.cancelDownloadJob.mockResolvedValue(undefined);

    await request(app).post("/api/download/job-cancel/cancel").expect(202, { ok: true });

    expect(mocks.cancelDownloadJob).toHaveBeenCalledWith("job-cancel");
  });

  it("streams completed item file", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ytdl-item-test-"));
    const filePath = path.join(tmpDir, "item.mp3");
    await fs.writeFile(filePath, "binary-data");

    mocks.getDownloadJobItemFile.mockReturnValue({
      filePath,
      downloadName: "item.mp3"
    });

    const response = await request(app).get("/api/download/job-file/items/item-1/file").expect(200);
    expect(response.headers["content-disposition"]).toContain("item.mp3");

    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});

describe("job admission", () => {
  it("returns retry guidance when the worker queue is full and removes uploaded cookies", async () => {
    const { AppError } = await import("../src/utils/errors");
    mocks.createDownloadJob.mockImplementationOnce(() => { throw new AppError("Download queue is at capacity.", 503); });
    const response = await request(app).post("/api/download")
      .field("urls", "https://youtu.be/a").field("format", "mp4")
      .attach("cookiesFile", Buffer.from("secret-cookie"), "cookies.txt").expect(503);
    expect(response.headers["retry-after"]).toBeTruthy();
    const cookiePath = mocks.createDownloadJob.mock.calls.at(-1)?.[0].cookiesFilePath;
    expect(cookiePath).toBeTruthy();
    await expect(fs.stat(cookiePath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rate limits creation before accepting cookie uploads without trusting forwarded headers", async () => {
    const { env } = await import("../src/config/env");
    const previous = env.creationRateLimit;
    env.creationRateLimit = 1;
    const limitedApp = createApp();
    try {
      mocks.createDownloadJob.mockReturnValue(queuedJob);
      await request(limitedApp).post("/api/download").field("urls", "https://youtu.be/a").field("format", "mp4").expect(202);
      const response = await request(limitedApp).post("/api/download").set("X-Forwarded-For", "203.0.113.8")
        .field("urls", "https://youtu.be/b").field("format", "mp4").expect(429);
      expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
      await request(limitedApp).get("/api/health").expect(200);
    } finally { env.creationRateLimit = previous; }
  });
});

describe("download options", () => {
  it("passes supported quality options to the job", async () => {
    mocks.createDownloadJob.mockReset().mockReturnValue(queuedJob);
    await request(createApp()).post("/api/download").field("urls", "https://youtu.be/a")
      .field("format", "mp4").field("videoResolution", "720").field("audioBitrate", "192").expect(202);
    expect(mocks.createDownloadJob.mock.calls[0][0]).toMatchObject({ videoResolution: 720, audioBitrate: 192 });
  });
  it.each([["videoResolution", "720;evil"], ["audioBitrate", "999"], ["videoResolution", "-1"]])("rejects unsupported %s=%s", async (key, value) => {
    await request(createApp()).post("/api/download").field("urls", "https://youtu.be/a")
      .field("format", "mp4").field(key, value).expect(400);
  });
  it("accepts exact retry pairs without expanding them into a cross-product", async () => {
    mocks.createDownloadJob.mockReset().mockReturnValue(queuedJob);
    const items = [{ url: "https://youtu.be/a", format: "mp3" }, { url: "https://youtu.be/b", format: "mp4" }];
    await request(createApp()).post("/api/download").field("items", JSON.stringify(items)).expect(202);
    expect(mocks.createDownloadJob.mock.calls[0][0].items).toEqual(items);
  });
  it.each(["not json", "[]", '[{"url":"https://example.com/a","format":"mp4"}]', '[{"url":"https://youtu.be/a","format":"exe"}]'])("rejects invalid retry item selection", async (items) => {
    await request(createApp()).post("/api/download").field("items", items).expect(400);
  });
});

describe("subtitle selections", () => {
  it("accepts explicit caption format/languages/source", async () => {
    mocks.createDownloadJob.mockReset().mockReturnValue(queuedJob);
    await request(createApp()).post("/api/download").field("urls", "https://youtu.be/a").field("format", "srt")
      .field("subtitleLanguages", "en,zh-Hant").field("subtitleSource", "automatic").expect(202);
    expect(mocks.createDownloadJob.mock.calls[0][0]).toMatchObject({formats:["srt"],subtitleLanguages:["en","zh-Hant"],subtitleSource:"automatic"});
  });
  it.each(["all", ".*", "en;--exec", "live_chat", "en,fr,de,es,it,ja"])("rejects unsafe or excessive languages: %s", async (value) => {
    await request(createApp()).post("/api/download").field("urls", "https://youtu.be/a").field("format", "vtt").field("subtitleLanguages", value).expect(400);
  });
  it("requires a language and validates source selection", async () => {
    await request(createApp()).post("/api/download").field("urls", "https://youtu.be/a").field("format", "srt").expect(400);
    await request(createApp()).post("/api/download").field("urls", "https://youtu.be/a").field("format", "srt").field("subtitleLanguages", "en").field("subtitleSource", "both").expect(400);
  });
  it("preserves the exact failed caption language during retry", async () => {
    mocks.createDownloadJob.mockReset().mockReturnValue(queuedJob);
    const items=[{url:"https://youtu.be/a",format:"vtt",subtitleLanguage:"zh-Hant",subtitleSource:"automatic"}];
    await request(createApp()).post("/api/download").field("items", JSON.stringify(items)).expect(202);
    expect(mocks.createDownloadJob.mock.calls[0][0].items).toEqual(items);
  });
});
