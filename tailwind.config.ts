import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // docs.xyra.dev theme (2026-12-10): channels from CSS vars in globals.css,
        // light by default (admin preview), night inside .docs-night.
        doc: {
          ink: "rgb(var(--doc-ink) / <alpha-value>)",
          paper: "rgb(var(--doc-paper) / <alpha-value>)",
          card: "rgb(var(--doc-card) / <alpha-value>)",
          canvas: "rgb(var(--doc-canvas) / <alpha-value>)",
          body: "rgb(var(--doc-body) / <alpha-value>)",
          muted: "rgb(var(--doc-muted) / <alpha-value>)",
          faint: "rgb(var(--doc-faint) / <alpha-value>)",
        },
        cream: "#F5F1EB",
        parchment: "#EDE8DF",
        ink: {
          DEFAULT: "#1a1a1a",
          light: "#4a4a4a",
          faint: "#8a8a7a",
        },
        "warm-white": "#FAFAF5",
        accent: {
          DEFAULT: "#C4A87C",
          dark: "#A08050",
        },
        muted: {
          DEFAULT: "hsl(0 0% 96%)",
          foreground: "hsl(0 0% 30%)",
        },
        card: {
          DEFAULT: "#ffffff",
          foreground: "#000000",
        },
        // Admin design system (src/app/admin/_ui/tokens.css). RGB-channel
        // variables so alpha works: bg-ui-accent/10.
        ui: {
          canvas: "rgb(var(--ui-canvas) / <alpha-value>)",
          surface: "rgb(var(--ui-surface) / <alpha-value>)",
          sunken: "rgb(var(--ui-sunken) / <alpha-value>)",
          line: "rgb(var(--ui-line) / <alpha-value>)",
          "line-strong": "rgb(var(--ui-line-strong) / <alpha-value>)",
          fg: "rgb(var(--ui-fg) / <alpha-value>)",
          "fg-2": "rgb(var(--ui-fg-2) / <alpha-value>)",
          muted: "rgb(var(--ui-muted) / <alpha-value>)",
          accent: "rgb(var(--ui-accent) / <alpha-value>)",
          "accent-text": "rgb(var(--ui-accent-text) / <alpha-value>)",
          good: "rgb(var(--ui-good) / <alpha-value>)",
          "good-bg": "rgb(var(--ui-good-bg) / <alpha-value>)",
          bad: "rgb(var(--ui-bad) / <alpha-value>)",
          "bad-bg": "rgb(var(--ui-bad-bg) / <alpha-value>)",
          warn: "rgb(var(--ui-warn) / <alpha-value>)",
          "warn-bg": "rgb(var(--ui-warn-bg) / <alpha-value>)",
          "warn-mark": "rgb(var(--ui-warn-mark) / <alpha-value>)",
        },
      },
      fontFamily: {
        serif: ["var(--font-playfair)", "Georgia", "serif"],
        body: ["var(--font-eb-garamond)", "Georgia", "serif"],
        mono: ["var(--font-jetbrains)", "Courier New", "monospace"],
      },
    },
  },
  plugins: [
    // phone: the same test as StartButton's isPhone, so a button can say what it will do there
    plugin(({ addVariant }) => addVariant("phone", "@media (pointer: coarse) and (max-width: 767px)")),
  ],
};
export default config;
