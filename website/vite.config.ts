import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const page = (p: string) => resolve(import.meta.dirname, p);

// One HTML file per page, each in its own folder, so every host serves clean URLs (/try/) with no rewrites.
// base "./" keeps asset paths relative, so dist/ works at a domain root or under a sub-path.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        home: page("index.html"),
        how: page("how-it-works/index.html"),
        try: page("try/index.html"),
        merchants: page("merchants/index.html"),
        protocol: page("protocol/index.html"),
        research: page("research/index.html"),
        docs: page("docs/index.html"),
        portal: page("portal/index.html"),
      },
    },
  },
});
