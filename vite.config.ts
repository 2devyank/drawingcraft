import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const geminiKey = env.GEMINI_API_KEY?.trim() || '';

  const geminiProxy = {
    '/api/gemini': {
      target: 'https://generativelanguage.googleapis.com',
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api\/gemini/, ''),
      headers: geminiKey ? { 'x-goog-api-key': geminiKey } : undefined
    }
  };

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      proxy: geminiProxy
    },
    preview: {
      host: '0.0.0.0',
      proxy: geminiProxy
    }
  };
});
