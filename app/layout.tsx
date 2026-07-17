import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShortsGenie — AI Shorts & Reels Generator",
  description:
    "Autonomous faceless short-form video generator: viral script, AI voiceover, word-level captions, generated visuals, music & emoji mascot — rendered in your browser.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Inter:wght@400;500;600;700&family=Bangers&family=Anton&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
