import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";
import { ThemeLock } from "@/components/theme-toggle";
import { themeBootScript } from "@/lib/theme";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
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
      className={`${inter.variable} ${manrope.variable} dark h-full overflow-hidden antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
      </head>
      <body className="h-full overflow-hidden bg-canvas font-sans">
        <ThemeLock />
        {children}
      </body>
    </html>
  );
}
