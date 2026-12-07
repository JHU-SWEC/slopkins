import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/features/winter/winter-frame.css";
import { BuiltBy } from "./built-by";
import { ThemeToggle } from "./theme-toggle";

// One font everywhere: Geist (and Geist Mono for code-like bits).
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Slopkins",
  // One line on what it does and the social side, like Beli and Instagram.
  description: "Rank JHU dining hall plates, check today's menus, and see what your friends are eating.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The script below sets data-theme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Saved choice, else the OS setting. Runs before first paint, so no flash. */}
        {/* Extensions (ad blockers) inject <script>s into <head> before hydration. */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t;try{if(localStorage.getItem("scores")==="rarity")document.documentElement.dataset.scores="rarity"}catch(e){}})()`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <ThemeToggle />
        <BuiltBy />
      </body>
    </html>
  );
}
