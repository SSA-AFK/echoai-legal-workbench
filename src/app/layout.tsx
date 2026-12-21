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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Noto+Sans+SC:wght@400;500;600;700&family=Noto+Serif+SC:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased overflow-hidden">{children}</body>
    </html>
  );
}
