import express, { NextFunction, Request, Response } from "express";
import path from "node:path";

import { requireSameOrigin } from "./middleware/sameOrigin";
import { createDownloadRoutes } from "./routes/downloadRoutes";
import { AppError } from "./utils/errors";
import { sanitizeLogValue } from "./utils/logging";

export function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(express.static(path.resolve(process.cwd(), "public")));

  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const startedAt = Date.now();
    const stamp = new Date().toISOString();
    const request = `${sanitizeLogValue(req.method)} ${sanitizeLogValue(req.path)}`;
    console.log(`[api ${stamp}] ${request} started`);

    res.on("finish", () => {
      const durationMs = Date.now() - startedAt;
      console.log(`[api ${stamp}] ${request} -> ${res.statusCode} (${durationMs}ms)`);
    });

    next();
  });

  app.use("/api", requireSameOrigin, createDownloadRoutes());

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) {
      if (error.statusCode === 503) res.setHeader("Retry-After", "60");
      res.status(error.statusCode).json({ message: error.message });
      return;
    }

    console.error("Unhandled request error.");
    res.status(500).json({ message: "An unexpected server error occurred." });
  });

  return app;
}
