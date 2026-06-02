import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devPgApi } from './dev-pg-api';

export default defineConfig({
  plugins: [devPgApi(), react(), tailwindcss()],
  server: {
    port: 5173,
  },
  build: {
    target: 'es2024',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('monaco-editor') || id.includes('@monaco-editor')) return 'monaco';
          if (id.includes('@xyflow')) return 'er-diagram';
          if (id.includes('recharts')) return 'charts';
          if (id.includes('@heroui')) return 'heroui';
          if (id.includes('@tanstack')) return 'tanstack';
          return undefined;
        },
      },
    },
  },
});
