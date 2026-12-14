import { defineConfig } from '@cloudflare/config'

export default defineConfig({
  worker: {
    name: 'qr-himmens',
    compatibilityDate: '2026-12-13',
    assets: { htmlHandling: 'drop-trailing-slash', notFoundHandling: '404-page' },
    observability: { enabled: false },
  },
})
