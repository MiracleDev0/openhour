import { Instrument_Sans, JetBrains_Mono, Newsreader } from "next/font/google";

// `subsets` only chooses which files are preloaded. Every subset Google has
// stays in the CSS behind a unicode-range, so Yoruba and Igbo names (Ìfẹ́,
// Ọlá, Ṣadé) still fetch latin-ext or vietnamese the moment a page uses those
// letters. Preloading only latin keeps the first load small on a phone.
export const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument-sans",
  display: "swap",
});

// Display moments only (business names, date headings), all at regular
// weight. The one static weight is a sixth the size of the variable font
// with optical sizing, and looks the same at these sizes.
export const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
  weight: "400",
});

// Only for booking links and codes in the dashboard: not worth preloading.
export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  preload: false,
});

export const fontVariables = [instrumentSans, newsreader, jetbrainsMono]
  .map((font) => font.variable)
  .join(" ");
