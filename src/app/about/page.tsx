import type { Metadata } from "next";
import { AboutExperience } from "./AboutExperience";

export const metadata: Metadata = {
  title: "关于 EchoAI · 破碎星辰，尘埃落定",
  description: "于破碎星辰中收束秩序，在尘埃落定处交付确信。EchoAI 本地优先的企业法务双轨智能文档工作台。",
};

export default async function AboutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" && params.next.startsWith("/?") ? params.next : "";
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";

  return <AboutExperience loginHref={loginHref} />;
}
