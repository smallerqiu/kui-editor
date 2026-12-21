import path from "node:path";
import react from "@vitejs/plugin-react";
import vueJsx from "@vitejs/plugin-vue-jsx";
import { defineConfig } from "vitest/config";

const resolve = (p: string) => path.resolve(import.meta.dirname, p);

export default defineConfig({
  plugins: [
    vueJsx({ include: /packages[\\/]vue[\\/].*\.tsx$/ }),
    react({ include: /packages[\\/]react[\\/].*\.tsx$/ }),
  ],
  resolve: {
    alias: [
      {
        find: "@kui-editor/core/style.css",
        replacement: resolve("packages/core/src/styles/k-editor.less"),
      },
      {
        find: /^kui-icons$/,
        replacement: resolve("packages/vue/node_modules/kui-icons/dist/kui-icons.esm.js"),
      },
      { find: "@kui-editor/core", replacement: resolve("packages/core/src/index.ts") },
      { find: "@kui-editor/vue", replacement: resolve("packages/vue/src/index.ts") },
      { find: "@kui-editor/react", replacement: resolve("packages/react/src/index.tsx") },
    ],
  },
  test: {
    environment: "jsdom", setupFiles:["./test-setup.ts"],
    include: ["packages/*/tests/**/*.test.{ts,tsx}"],
    css: false,
    restoreMocks: true,
  },
});
