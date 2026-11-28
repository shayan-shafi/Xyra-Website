import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Playfair_Display, EB_Garamond, JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";
import SmoothScroll from "@/components/SmoothScroll";
import AnalyticsProvider from "@/components/AnalyticsProvider";
import XPixel from "@/components/XPixel";
import { SITE_URL } from "@/lib/site";

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  // italic: the app's preview card + dashboard tiles use PlayfairDisplay_400Regular_Italic
  style: ["normal", "italic"],
  display: "swap",
});

const garamond = EB_Garamond({
  variable: "--font-eb-garamond",
  subsets: ["latin"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

// The new look's one sans (how it works first; the rest of the page follows).
const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
  display: "swap",
});


// maximumScale: 1 stops iOS Safari's forced zoom-in when focusing an input —
// the bouncer composer was blowing the whole layout apart on phones. Since
// iOS 10, Safari ignores maximum-scale for USER pinch-zoom (accessibility),
// so this only suppresses the auto-zoom heuristic.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: {
    types: { "application/rss+xml": "/blog/rss.xml" },
  },
  title: "xyra — iCloud storage but for AI",
  description:
    "One brain for every AI you use. Tell xyra about your life once, and Claude, ChatGPT and Gemini all know you. Start your brain at xyra.dev.",
  keywords: [
    "AI dashboard",
    "productivity",
    "personal operating system",
    "knowledge graph",
    "AI assistant",
  ],
  openGraph: {
    title: "xyra — iCloud storage but for AI",
    description: "One brain for every AI you use. Tell xyra once, and Claude, ChatGPT and Gemini all know you.",
    type: "website",
    siteName: "xyra",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "xyra — iCloud storage but for AI",
    description: "One brain for every AI you use. Tell xyra once, and Claude, ChatGPT and Gemini all know you.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        className={`${playfair.variable} ${garamond.variable} ${jetbrains.variable} ${schibsted.variable} antialiased`}
      >
        <SmoothScroll />
        {children}
        <Suspense fallback={null}>
          <AnalyticsProvider />
        </Suspense>
        <XPixel />
      </body>
    </html>
  );
}
