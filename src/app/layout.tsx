import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { THEME_SCRIPT } from "@/ui/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  // Shared links need a full address. Without APP_URL, Next falls back to the one Vercel gives the deployment.
  ...(process.env.APP_URL && { metadataBase: new URL(process.env.APP_URL) }),
  title: { default: "Countersign", template: "%s · Countersign" },
  description: "Checks who could have faked a payment request before any money moves.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0f12" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
