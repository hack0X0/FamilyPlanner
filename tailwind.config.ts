import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        accent: { DEFAULT: "#5f7a6b", dark: "#4d6658", soft: "#e3ece6" }, // muted sage
        cream: "#f7f6f2", // page background
        sand: "#f1efe8", // input fills, chips, hover
        line: "#e6e2d9", // warm borders
        ink: "#2e332f", // primary text
        dim: "#747a72", // secondary text
        clay: { DEFAULT: "#bf7448", soft: "#f8ecdf" }, // peach: banners, "renews in" badges
        water: { DEFAULT: "#9db8c4", soft: "#e6eff3" }, // water, event chips
        danger: { DEFAULT: "#b3544a", soft: "#f9e5e2" }, // allergies, urgent refills
      },
      fontFamily: {
        sans: ['"Avenir Next"', "Avenir", "system-ui", "-apple-system", '"Segoe UI"', "sans-serif"],
        serif: ["Georgia", '"Times New Roman"', "serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(46,51,47,0.04), 0 8px 24px -18px rgba(46,51,47,0.18)",
      },
    },
  },
  plugins: [],
} satisfies Config;
