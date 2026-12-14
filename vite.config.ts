import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // One React for the app and the design foundation, however the packages are laid out on disk.
  resolve: { dedupe: ["react", "react-dom"] },
});
