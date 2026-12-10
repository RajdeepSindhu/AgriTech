// Root layout: wraps every page with fonts, the masthead and the footer note.
// Fonts are downloaded at build time by next/font and self-hosted (no requests to Google at runtime),
// exposed as CSS variables (--font-sans / --font-mono / --font-serif) used in globals.css.

import { Inter, JetBrains_Mono, Playfair_Display } from "next/font/google";
import Masthead from "@/components/Masthead";
import "./globals.css";

const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });
const serif = Playfair_Display({ variable: "--font-serif", subsets: ["latin"], weight: ["600", "700"] });

export const metadata = {
  title: "Krishi Intelligence",
  description: "AgriTech Mandi-to-Market supply chain dashboard, price forecasts and crop suggestions.",
};

// Applies a saved Light/Dark choice before first paint (no flash). Without one, CSS follows the OS setting.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

// suppressHydrationWarning on <html>: the theme script may add data-theme before React loads,
// which React would otherwise report as a mismatch.
export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <div className="page">
          <Masthead />
          <main>{children}</main>
          <p className="footer-note">
            Data: cleaned datathon datasets, Jan–Sep 2026. Forecasts and suggestions were computed ahead of time and are read
            from the same SQLite database.
          </p>
        </div>
      </body>
    </html>
  );
}
