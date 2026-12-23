import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GoingProvider } from "@/components/going";
import { JUMP_ONCE } from "@/components/jump-once";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { LogoutNote } from "./logout/logout-note";
import "./globals.css";

// Both fonts are open (OFL). The licences stand beside the files.
const petrona = localFont({
  src: [
    { path: "./fonts/petrona.woff2", weight: "200 500", style: "normal" },
    { path: "./fonts/petrona-italic.woff2", weight: "200 500", style: "italic" },
  ],
  variable: "--font-petrona",
  adjustFontFallback: "Times New Roman",
});
const figtree = localFont({ src: "./fonts/figtree.woff2", weight: "400 700", variable: "--font-figtree" });

export const metadata: Metadata = {
  title: "SunwayFinder",
  description: "SunwayFinder lost and found",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#FFF6E3", viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The script below marks <html> before React knows it.
    <html lang="en" className={`${petrona.variable} ${figtree.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: JUMP_ONCE }} />
        <a href="#main-content" className="skip">
          Skip to main content
        </a>
        <GoingProvider>
          <SiteHeader />
          {children}
          <SiteFooter />
        </GoingProvider>
        <LogoutNote />
      </body>
    </html>
  );
}
