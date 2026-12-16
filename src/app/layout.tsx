import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeSync } from "@/components/network/ThemeSync";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Who files together: 90th Texas Legislature",
  description:
    "Network of Texas House and Senate members linked by the bills they file together in the 90th Legislature: joint authors, duplicate bills and House-Senate companion bills.",
  other: {
    "claude:search":
      "An interactive network dashboard of the 90th Texas Legislature showing which House and Senate members file bills together. Switches choose the chamber and the kinds of ties; clicking a member lists the bills behind each tie. Includes centrality measures, community detection and party homophily tests, like a co-sponsorship network.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
