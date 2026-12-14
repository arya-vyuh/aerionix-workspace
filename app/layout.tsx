import "./globals.css";
import type { Metadata, Viewport } from "next";
import { getCtx } from "@/lib/ctx";

export const metadata: Metadata = { title: { default: "Aerionix Workspace", template: "%s · Aerionix Workspace" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx().catch(() => null);
  const theme = ctx?.user.theme ?? "system";
  const script = `(function(){var t=${JSON.stringify(theme)};if(t==='system'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t})()`;
  const brand = ctx?.company.brand_color;
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: script }} />
        {brand && /^#[0-9a-fA-F]{6}$/.test(brand) && <style>{`:root{--brand:${brand}}`}</style>}
      </head>
      <body>{children}</body>
    </html>
  );
}
