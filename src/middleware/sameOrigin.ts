import { RequestHandler } from "express";
import { AppError } from "../utils/errors";

const readMethods = new Set(["GET", "HEAD", "OPTIONS"]);

function originHost(origin: string): string | undefined {
  try {
    return new URL(origin).host;
  } catch {
    return undefined;
  }
}

// A browser lets any web page send a form to this server, including one bound to localhost.
// Only accept state-changing requests from the app's own page or from clients that are not browsers.
export const requireSameOrigin: RequestHandler = (req, _res, next) => {
  if (readMethods.has(req.method)) return next();

  // Browsers set this on HTTPS and localhost, and pages cannot change it. It stays correct behind
  // a proxy that rewrites Host.
  const fetchSite = req.get("sec-fetch-site");
  const origin = req.get("origin");
  const allowed = fetchSite
    ? fetchSite === "same-origin" || fetchSite === "none"
    : origin === undefined || originHost(origin) === req.get("host")?.toLowerCase();

  next(allowed ? undefined : new AppError("Requests from other sites are not allowed.", 403));
};
