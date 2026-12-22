/** Users page settings. Change them here, not in the code. */

/** The link in an invite. */
export const SITE_URL = "https://ark-platform-weston-version.vercel.app";

/** The email service the app knows how to use. It needs the two environment variables below, locally and on Vercel. */
export const EMAIL_SERVICE = { name: "Resend", url: "https://resend.com", keyVar: "RESEND_API_KEY", fromVar: "EMAIL_FROM" } as const;
