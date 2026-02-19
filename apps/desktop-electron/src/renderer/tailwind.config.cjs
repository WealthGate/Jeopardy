/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["Manrope", "sans-serif"],
        body: ["IBM Plex Sans", "sans-serif"]
      },
      boxShadow: {
        tile: "0 18px 40px rgba(0,0,0,0.28)",
        neon: "0 0 24px rgba(64,255,216,0.45)"
      }
    }
  },
  plugins: []
};
