export type AuthSetCookie = {
  name: string;
  value: string;
  path: string;
  httpOnly: true;
  secure: true;
  sameSite: "none" | "lax";
  maxAge?: number;
  expires?: Date;
};

/** Live OAuth returns from neonauth. Lax cookies never come back; localhost does not hit that hop. */
export function authCookieSameSite(env = process.env.VERCEL_ENV): "none" | "lax" {
  return env === "production" ? "none" : "lax";
}

/** One decode. The proxy cookie parser decodes twice and corrupts the token. */
export function authCookieFromSetCookie(header: string, sameSite: "none" | "lax"): AuthSetCookie | null {
  const parts = header.split(";").map((part) => part.trim()).filter(Boolean);
  const pair = parts[0];
  if (!pair) return null;
  const eq = pair.indexOf("=");
  if (eq <= 0) return null;
  const name = pair.slice(0, eq).trim();
  if (!name) return null;
  let value = pair.slice(eq + 1);
  try {
    value = decodeURIComponent(value);
  } catch {
    /* Keep the raw value when it is not percent-encoded. */
  }
  let path = "/";
  let maxAge: number | undefined;
  let expires: Date | undefined;
  for (const attr of parts.slice(1)) {
    const sep = attr.indexOf("=");
    const key = (sep === -1 ? attr : attr.slice(0, sep)).trim().toLowerCase();
    const attrValue = sep === -1 ? "" : attr.slice(sep + 1).trim();
    if (key === "path" && attrValue) path = attrValue;
    else if (key === "max-age") {
      const n = Number(attrValue);
      if (Number.isFinite(n)) maxAge = n;
    } else if (key === "expires") {
      const date = new Date(attrValue);
      if (!Number.isNaN(date.getTime())) expires = date;
    }
  }
  return {
    name,
    value,
    path,
    httpOnly: true,
    secure: true,
    sameSite,
    ...(maxAge !== undefined ? { maxAge } : {}),
    ...(expires ? { expires } : {}),
  };
}
