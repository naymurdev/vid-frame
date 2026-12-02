import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const proxy = { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true, timeout: 150000, proxyTimeout: 150000 } }
export default defineConfig({ plugins: [react()], server: { proxy }, preview: { proxy } })
