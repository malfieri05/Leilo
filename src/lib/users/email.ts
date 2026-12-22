import { EMAIL_SERVICE } from "@/config/users";

/** Plain-text email through Resend. Off until both environment variables are set. */

function settings() {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  return key && from ? { key, from } : null;
}

export function emailReady() {
  return settings() !== null;
}

export async function sendEmail(
  message: { to: string; subject: string; text: string },
  request: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const config = settings();
  if (!config) return { ok: false, message: `${EMAIL_SERVICE.name} is not set up.` };
  try {
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok ? { ok: true } : { ok: false, message: `${EMAIL_SERVICE.name} refused the email (${response.status}).` };
  } catch {
    return { ok: false, message: `${EMAIL_SERVICE.name} could not be reached. Try again.` };
  }
}
