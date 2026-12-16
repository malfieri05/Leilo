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

const SESSION_COOKIE_NAMES = new Set([
  "__Secure-neon-auth.session_token",
  "__Secure-neon-auth.local.session_data",
]);

/** Drop the stored session so the OAuth verifier is what Neon exchanges. */
export function cookieHeaderForVerifierExchange(header: string | null) {
  if (!header) return "";
  return header
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      const eq = part.indexOf("=");
      const name = (eq === -1 ? part : part.slice(0, eq)).trim();
      return name.length > 0 && !SESSION_COOKIE_NAMES.has(name);
    })
    .join("; ");
}

const PARENT_DOMAIN = "leilodashboard.com";

/** Next's cookie jar keeps one cookie per name, so a domain clear cannot share it with the new host-only token. */
export function parentDomainClearHeaders(host: string | null) {
  const bare = host?.split(":")[0];
  if (bare !== PARENT_DOMAIN && bare !== `www.${PARENT_DOMAIN}`) return [];
  const expires = "Thu, 01 Jan 1970 00:00:00 GMT";
  return [...SESSION_COOKIE_NAMES].map(
    (name) =>
      `${name}=; Path=/; Domain=${PARENT_DOMAIN}; Expires=${expires}; Max-Age=0; Secure; HttpOnly; SameSite=Lax`,
  );
}

export function withParentDomainClears(existing: string | null, host: string | null) {
  const extra = parentDomainClearHeaders(host);
  if (extra.length === 0) return existing;
  return existing ? `${existing}, ${extra.join(", ")}` : extra.join(", ");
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
