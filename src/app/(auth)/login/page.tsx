import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LoginForm } from "@/app/(auth)/login/login-form";
import { safeNextPath } from "@/lib/auth/redirect";
import { resolveSession } from "@/lib/auth/server";

export const instant = false;

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<LoginForm next="/sales" initialError={null} />}>
      <LoginGate searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginGate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const session = await resolveSession();
  if (session.status === "ok") redirect(next);

  const errorCode = Array.isArray(params.error) ? params.error[0] : params.error;
  return <LoginForm next={next} initialError={errorCopy(session.status === "denied" ? "denied" : errorCode)} />;
}

function errorCopy(code: string | undefined) {
  if (!code) return null;
  if (code === "denied") return "That Google account is not invited. Use the email your admin added.";
  return "Google sign-in did not finish. Try again.";
}
