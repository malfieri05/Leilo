import type { Metadata } from "next";
import { Suspense } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Montserrat } from "next/font/google";
import { ThemeLock } from "@/components/theme-toggle";
import { themeBootScript } from "@/lib/theme";
import "./globals.css";

/** Body font. Headings use Univers from /public/brand (see globals.css). */
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: {
    default: "Leilo Sales HQ",
    template: "%s · Leilo Sales HQ",
  },
  description: "Internal sales dashboard for the Head of Sales at Leilo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${montserrat.variable} h-full overflow-hidden antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
        {/* Every page title uses Univers Bold, so start it with the page instead of after the stylesheet. */}
        <link rel="preload" href="/brand/UniversBold.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
      </head>
      <body className="h-full overflow-hidden bg-canvas font-sans">
        <ThemeLock />
        {children}
        {/* Real-visitor page timing on Vercel. Sends nothing until it is turned on for the project. */}
        <Suspense fallback={null}>
          <SpeedInsights />
        </Suspense>
      </body>
    </html>
  );
}
