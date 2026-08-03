import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devPgApi } from './dev-pg-api';

export default defineConfig({
  // Rutas relativas al documento, no absolutas a la raíz del dominio. Es lo que
  // permite servir la misma compilación colgada de un prefijo: los `import()`
  // dinámicos ya resolvían bien —son relativos al módulo— pero el precargador
  // de dependencias construía `/assets/…` con la base horneada, y bajo prefijo
  // esos ficheros los pedía a otro servidor. Exige que el documento se sirva con
  // barra final, para que el directorio base sea el correcto.
  base: './',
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
