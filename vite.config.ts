import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { studioAI } from './server'
export default defineConfig({ plugins: [react(), studioAI()], build: { chunkSizeWarningLimit: 750 } })
