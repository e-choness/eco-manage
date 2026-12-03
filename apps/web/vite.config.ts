import path from "path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries every page uses in chunks of their own, which stay cached across releases
        // that only change the app. three.js isn't listed: it loads only with a 3D scene.
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/, priority: 2 },
            { name: "vendor", test: /[\\/]node_modules[\\/](zod|luxon|axios|@tanstack|@radix-ui|@floating-ui|bignumber\.js|json-bigint|tailwind-merge)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    host: true,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://api:3000',
        changeOrigin: true,
      },
      // Processed 3D models (P5-02): object storage, standing in for the CDN in development.
      '/cdn': {
        target: process.env.CDN_PROXY_TARGET || 'http://objects:9000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/cdn/, '/ecomanage-assets'),
      },
    },
    allowedHosts: [
      'localhost',
      // compose service name, used by containers such as the E2E runner
      'web',
      // GitHub Codespaces' forwarded ports (.devcontainer opens the app on 5173)
      '.app.github.dev',
    ],
    watch: {
      ignored: ['**/node_modules/**', '**/dist/**', '**/public/**', '**/log/**']
    }
  },
})
