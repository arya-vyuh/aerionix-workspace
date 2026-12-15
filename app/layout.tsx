import "./globals.css";
import type { Metadata, Viewport } from "next";
import { getCtx } from "@/lib/ctx";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";

// Same typefaces as aerionix.in: Space Grotesk for headings, Geist for text, Geist Mono for labels.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });

export const metadata: Metadata = { title: { default: "Aerionix Workspace", template: "%s · Aerionix Workspace" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx().catch(() => null);
  const theme = ctx?.user.theme ?? "system";
  const script = `(function(){var t=${JSON.stringify(theme)};if(t==='system'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t})()`;
  const palette = ctx?.user.palette ?? ctx?.company.default_palette ?? "aerionix";
  // The custom brand colour from Settings applies to the Graphite theme; the other themes have fixed, contrast-checked accents.
  const brand = palette === "graphite" ? ctx?.company.brand_color : undefined;
  // Pick black or white text on the brand colour, whichever has the higher WCAG contrast; same colour in both themes.
  const brandText = (hex: string) => {
    const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return (1.05) / (L + 0.05) >= (L + 0.05) / 0.05 ? "#ffffff" : "#0f0f12";
  };
  return (
    <html lang="en-IN" data-palette={palette} className={`${geist.variable} ${geistMono.variable} ${grotesk.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: script }} />
        {brand && /^#[0-9a-fA-F]{6}$/.test(brand) && <style>{`:root[data-palette="graphite"]{--brand:${brand};--brand-text:${brandText(brand)};--accent-line:${brand}}`}</style>}
      </head>
      <body>{children}</body>
    </html>
  );
}
