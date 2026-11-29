import { createHmac, timingSafeEqual } from "node:crypto";

export function symboWebhookSecret(): string | null {
  const value =
    process.env.SYMBO_WEBHOOK_SECRET?.trim() ||
    process.env.SYMO_WEBHOOK_SECRET?.trim() ||
    "";
  return value || null;
}

/** Symbo signs the raw request body with HMAC-SHA256 (hex) in `X-Hmac-Signature`. */
export function verifySymboWebhookSignature(rawBody: string, signatureHeader: string | null, secret: string) {
  if (!signatureHeader?.trim()) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const received = signatureHeader.trim().toLowerCase();
  const computed = expected.toLowerCase();
  if (received.length !== computed.length) return false;
  try {
    return timingSafeEqual(Buffer.from(received, "utf8"), Buffer.from(computed, "utf8"));
  } catch {
    return false;
  }
}