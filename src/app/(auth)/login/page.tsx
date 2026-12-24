import { redirect } from "next/navigation";
import { LoginForm } from "@/app/(auth)/login/login-form";
import { loginErrorMessage } from "@/lib/auth/login-error";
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

  return <LoginForm next={next} initialError={loginErrorMessage(params.error)} />;
}
