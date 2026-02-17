import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          // Core Vue framework
          'vue-vendor': ['vue', 'vue-router', 'pinia'],
          // Visualization libraries
          'd3': ['d3'],
          // Map library
          'leaflet': ['leaflet'],
          // Database
          'dexie': ['dexie'],
          // ML/AI (heavy)
          'ml': ['onnxruntime-web', '@huggingface/transformers', '@mediapipe/tasks-vision'],
        },
      },
    },
  },
})
