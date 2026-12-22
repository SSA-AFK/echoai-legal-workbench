import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EchoAI · 企业法务 AI 知识库与合同审查工作台",
  description: "本地优先的双轨智能法律文档工作台：后台自动路由权威规则、拟真 A4 红删绿增修订、高风险清零合规门禁",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased overflow-hidden">{children}</body>
    </html>
  );
}
