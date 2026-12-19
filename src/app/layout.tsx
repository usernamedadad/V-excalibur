import type { Metadata } from "next";
import "./globals.css";
import "./handdrawn-fonts.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { LanguageProvider } from "@/components/LanguageProvider";

export const metadata: Metadata = {
  title: "V-Excalibur — An AI workspace for freehand drawing",
  icons: { icon: "/brand/v-excalibur-blue.svg" },
  description: "V-Excalibur：用自然语言创作可编辑图表，支持 Excalidraw 手绘画布与 Mermaid 结构化图表。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.EXCALIDRAW_ASSET_PATH = "/";
              (function() {
                try {
                  if (localStorage.getItem('vex.sidebar') === 'collapsed' || sessionStorage.getItem('vex.sidebar.scroll') === 'collapsed') {
                    document.documentElement.dataset.workbenchSidebar = 'collapsed';
                  }
                } catch(e) {}
                try {
                  var theme = localStorage.getItem('theme');
                  if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                  var locale = localStorage.getItem('autoflow.locale');
                  if (locale === 'en' || locale === 'zh-CN') {
                    document.documentElement.lang = locale;
                    document.documentElement.dataset.locale = locale;
                  }
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased">
        <LanguageProvider>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster />
        </LanguageProvider>
      </body>
    </html>
  );
}
