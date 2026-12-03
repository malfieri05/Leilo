import { timingSafeEqual } from "node:crypto";

export function cronSecret() {
  const value = process.env.CRON_SECRET?.trim() ?? "";
  return value || null;
}

export function cronAuthorization(request: Request): "ok" | "missing" | "denied" {
  const secret = cronSecret();
  if (!secret) return "missing";
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  const left = Buffer.from(token);
  const right = Buffer.from(secret);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return "denied";
  return "ok";
}
