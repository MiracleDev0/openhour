import { Instrument_Sans, JetBrains_Mono, Newsreader } from "next/font/google";

// Yoruba and Igbo names (Ìfẹ́, Ọlá, Ṣadé) need letters and combining marks
// beyond basic Latin: latin-ext and, where the font has it, vietnamese
// (which carries the dot-below vowels and combining tone marks).
export const instrumentSans = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-instrument-sans",
  display: "swap",
});

export const newsreader = Newsreader({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-newsreader",
  display: "swap",
  axes: ["opsz"],
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const fontVariables = [instrumentSans, newsreader, jetbrainsMono]
  .map((font) => font.variable)
  .join(" ");
