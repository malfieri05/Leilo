import { redirect } from "next/navigation";
import { LoginForm } from "@/app/(auth)/login/login-form";
import { safeNextPath } from "@/lib/auth/redirect";
import { getSessionUser } from "@/lib/auth/server";

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const user = await getSessionUser();
  if (user) redirect(next);

  const errorCode = Array.isArray(params.error) ? params.error[0] : params.error;
  return <LoginForm next={next} initialError={errorCopy(errorCode)} />;
}

function errorCopy(code: string | undefined) {
  if (!code) return null;
  if (code === "denied" || code === "access_denied") {
    return "Google sign-in was cancelled, or this account is not invited.";
  }
  return "Google sign-in did not finish. Try again.";
}
