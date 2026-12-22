import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { EchoWorkbench } from "@/components/workbench/EchoWorkbench";
import { cookieName, hash, lookup } from "@/lib/auth/session";

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = lookup(hash((await cookies()).get(cookieName)?.value ?? ""));
  if (!user) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      if (typeof value === "string") query.set(key, value);
    }
    redirect(query.size ? "/about?next=" + encodeURIComponent("/?" + query) : "/about");
  }
  return <EchoWorkbench uid={user.uid} role={user.role} />;
}
