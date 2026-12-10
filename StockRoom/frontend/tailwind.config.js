/** @type {import('tailwindcss').Config} */
export default {
  // Tell Tailwind which files to scan for CSS class names
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Custom Myntra-inspired vibrant brand colors for Kashvi Apparel
      colors: {
        kashviPink: '#FF3F6C',
        kashviCoral: '#FF5E62',
        kashviAmber: '#FF905A',
      }
    },
  },
  plugins: [],
}