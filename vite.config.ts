import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // App is realtime/write-heavy against Supabase (see DECISIONS.md's
      // network-resilience notes) — offline data isn't meaningfully usable,
      // so this only precaches the built app shell (installability +
      // faster reloads), not an offline-data strategy.
      manifest: {
        name: 'Kaki',
        short_name: 'Kaki',
        description: 'Elder walk routing and check-in, for caregivers and the people they care for.',
        start_url: '/',
        display: 'standalone',
        background_color: '#EEF3F2',
        theme_color: '#189189',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
