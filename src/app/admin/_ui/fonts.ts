import { Instrument_Sans } from "next/font/google";

// UI + numbers: Instrument Sans (variable wght 400–700 + wdth 75–100, one file).
// Proportional figures by default, `tnum` for columns, the wdth axis gives the
// slightly condensed KPI figures. Codes/IDs use JetBrains Mono, which the root
// layout already loads site-wide (--font-jetbrains), so it costs nothing here.
// Why this pairing: SPEC.md §2.
export const uiFont = Instrument_Sans({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-ui",
  display: "swap",
});
