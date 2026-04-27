import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#09090B",
        card: "#111113",
        input: "#1A1A1D",
        border: "#1F1F23",
        muted: "#26262B",
        foreground: "#F4F4F5",
        subtle: "#A1A1AA",
        accent: {
          DEFAULT: "#2DD4BF",
          hover: "#14B8A6",
          glow: "rgba(45, 212, 191, 0.35)",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(45,212,191,0.2), 0 8px 32px -8px rgba(45,212,191,0.45)",
        "glow-lg": "0 0 60px -10px rgba(45,212,191,0.5)",
        card: "0 1px 0 0 rgba(255,255,255,0.04) inset, 0 8px 24px -12px rgba(0,0,0,0.6)",
      },
      backgroundImage: {
        "grid-fade":
          "radial-gradient(circle at 50% 0%, rgba(45,212,191,0.12), transparent 60%)",
        "hero-gradient":
          "radial-gradient(ellipse 80% 50% at 50% -10%, rgba(45,212,191,0.18), transparent 60%)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(12px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.6s ease-out",
        shimmer: "shimmer 3s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
