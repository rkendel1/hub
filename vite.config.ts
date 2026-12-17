import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { target } from "./feltkit/_target.ts";

export default defineConfig({
  plugins: [react()],
  define: { __HUB_TARGET__: JSON.stringify(target) },
  // One React for the app and the design foundation, however the packages are laid out on disk.
  resolve: { dedupe: ["react", "react-dom"] },
});
