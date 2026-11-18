import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#090D0B",
        panel: "#111915",
        line: "#26352D",
        moss: "#A4D5A2",
        muted: "#93A39A",
      },
      boxShadow: { glow: "0 0 50px rgba(164,213,162,.08)" },
    },
  },
  plugins: [],
};
export default config;
