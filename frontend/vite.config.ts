import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Saat development, semua request /api diteruskan ke server Go di port 8080.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8080' },
  },
})
