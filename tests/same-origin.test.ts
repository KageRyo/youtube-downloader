import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createDownloadJob: vi.fn(),
  getDownloadJob: vi.fn(),
  getDownloadJobFile: vi.fn(),
  getDownloadJobItemFile: vi.fn(),
  cancelDownloadJob: vi.fn()
}));

vi.mock("../src/services/downloadJobService", () => mocks);

import { createApp } from "../src/app";

const url = "https://youtu.be/dQw4w9WgXcQ";

function submit(headers: Record<string, string>) {
  return request(createApp()).post("/api/download").set(headers).field("urls", url).field("format", "mp3");
}

describe("cross-site request protection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.createDownloadJob.mockResolvedValue({ id: "job-123", status: "queued" });
  });

  it.each([
    ["a cross-site fetch", { "Sec-Fetch-Site": "cross-site", Origin: "https://attacker.example" }],
    ["another port or subdomain", { "Sec-Fetch-Site": "same-site", Origin: "http://localhost:5000", Host: "localhost:3000" }],
    ["a foreign Origin without fetch metadata", { Origin: "http://attacker.example", Host: "192.168.1.20:3000" }],
    ["an opaque Origin", { Origin: "null", Host: "localhost:3000" }],
    ["a malformed Origin", { Origin: "not a url", Host: "localhost:3000" }]
  ])("rejects %s before creating a job", async (_name, headers) => {
    await submit(headers).expect(403);
    expect(mocks.createDownloadJob).not.toHaveBeenCalled();
  });

  it.each([
    ["the page itself", { "Sec-Fetch-Site": "same-origin", Origin: "http://localhost:3000", Host: "localhost:3000" }],
    ["an HTTPS proxy that changes Host", { "Sec-Fetch-Site": "same-origin", Origin: "https://downloads.example", Host: "127.0.0.1:3000" }],
    ["a plain HTTP page on the local network", { Origin: "http://192.168.1.20:3000", Host: "192.168.1.20:3000" }],
    ["a command-line client", {}]
  ])("accepts %s", async (_name, headers) => {
    await submit(headers).expect(202);
    expect(mocks.createDownloadJob).toHaveBeenCalledOnce();
  });

  it("also protects preview and cancel, but not reads", async () => {
    const app = createApp();
    const headers = { "Sec-Fetch-Site": "cross-site" };
    await request(app).post("/api/preview").set(headers).send({ urls: [url] }).expect(403);
    await request(app).post("/api/download/job-123/cancel").set(headers).expect(403);
    expect(mocks.cancelDownloadJob).not.toHaveBeenCalled();
    await request(app).get("/api/health").set(headers).expect(200);
  });

  it("does not let cross-site requests use up the submission limit", async () => {
    const app = createApp();
    for (let i = 0; i < 12; i += 1) {
      await request(app).post("/api/download").set({ "Sec-Fetch-Site": "cross-site" }).expect(403);
    }
    await request(app).post("/api/download").field("urls", url).field("format", "mp3").expect(202);
  });
});
