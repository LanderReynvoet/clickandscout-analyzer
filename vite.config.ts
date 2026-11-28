import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' zodat de build ook onder https://<user>.github.io/<repo>/ werkt
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2500 },
})
