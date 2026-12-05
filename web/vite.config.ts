import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export default defineConfig({
  plugins: [{
    name: 'stock-replay-offline-shell',
    apply: 'build',
    generateBundle(_, bundle) {
      const shell = ['/', '/api/stock-replay/demo',
        ...Object.keys(bundle).filter(file => /\.(js|css|woff2)$/.test(file)).sort().map(file => '/' + file)]
      const worker = readFileSync(new URL('./stock-offline.template.js', import.meta.url), 'utf8')
      const version = createHash('sha256').update(JSON.stringify(shell)).update(worker).digest('hex').slice(0, 16)
      this.emitFile({
        type: 'asset',
        fileName: 'stock-offline.js',
        source: 'const cacheName = "market-making-stock-shell-' + version + '";\nconst shell = ' + JSON.stringify(shell) + ';\n' + worker,
      })
    },
  }],
  server: {
    proxy: { '/api': 'http://127.0.0.1:3000' }
  }
})
