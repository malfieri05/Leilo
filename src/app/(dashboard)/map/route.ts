import { redirect } from "next/navigation";
import { oldMapHref } from "@/lib/nav";

/** The old Map page, now two pages. Saved links keep working and keep their query string. */
export function GET(request: Request) {
  redirect(oldMapHref(new URL(request.url).search));
}
