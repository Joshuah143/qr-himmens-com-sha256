import { relative, resolve } from 'node:path'
import { readFile, writeFile, copyFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'
import { InputConfigSchema } from '@cloudflare/config'
import { cleanBuildOutputDir, writeAssets, writeRootConfig, writeWorkerConfig } from '@cloudflare/build-output-utils'
import config from './cloudflare.config.ts'
import { origin, pages } from './src/pages.ts'
import { encode } from './src/qr.ts'

const example = encode('https://example.com', 'H')
const storyFile = resolve('why-i-made-this.txt')

async function readStory() {
  const text = await readFile(storyFile, 'utf8')
  return text.trim()
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .split(/\r?\n\s*\r?\n/)
    .map(paragraph => '<p>' + paragraph.replace(/\r?\n/g, ' ') + '</p>')
    .join('\n          ')
}

async function digest(file) {
  return createHash('sha256').update(await readFile('dist/' + file)).digest()
}

async function writeChecksums() {
  const files = await readdir('dist', { recursive: true, withFileTypes: true })
  const paths = files.filter(entry => entry.isFile())
    .map(entry => relative('dist', resolve(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter(path => path !== 'SHA256SUMS.txt').sort()
  const lines = await Promise.all(paths.map(async path => (await digest(path)).toString('hex') + '  ' + path))
  await writeFile('dist/SHA256SUMS.txt', lines.join('\n') + '\n')
}

function render(template, route, story, fingerprint = '') {
  const page = pages[route]
  const content = {
    ...page, canonical: origin + route, route, story, fingerprint,
    exampleSize: example.size, examplePath: example.path, exampleCenter: example.size / 2,
  }
  return template
    .replace(/{{(\w+)}}/g, (_, key) => content[key])
    .replace(/id="(\w+)-tab"/g, (id, tab) => id + (tab === page.tab
      ? ' aria-selected="true"' : ' aria-selected="false" tabindex="-1"'))
    .replace(/id="(\w+)-panel"/g, (id, tab) => id + (tab === page.tab ? '' : ' hidden'))
}

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    modulePreload: false,
    cssMinify: false,
  },
  plugins: [{
    name: 'utility-pages',
    enforce: 'post',
    handleHotUpdate({ file, server }) {
      if (file === storyFile) {
        server.ws.send({ type: 'full-reload' })
        return []
      }
    },
    async transformIndexHtml(html, ctx) {
      if (!ctx.server) return html
      const path = ctx.originalUrl?.split('?')[0]
      return render(html, Object.hasOwn(pages, path) ? path : '/', await readStory())
    },
    async writeBundle() {
      // The three entry points share one script, stylesheet and HTML template.
      const html = await readFile('dist/index.html', 'utf8')
      const script = await digest(html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1])
      const style = await digest(html.match(/href="\.\/(assets\/[^"]+\.css)"/)[1])
      const template = html
        .replace('<script type="module" crossorigin', `<script defer integrity="sha256-${script.toString('base64')}"`)
        .replace('rel="stylesheet" crossorigin', `rel="stylesheet" integrity="sha256-${style.toString('base64')}"`)
      const hash = script.toString('hex')
      const fingerprint = `<a href="./SHA256SUMS.txt" title="Generator SHA-256: ${hash}">Generator SHA-256 <code>${hash.slice(0, 12)}</code></a>`
      const story = await readStory()
      const urls = []
      for (const route of Object.keys(pages)) {
        const path = route === '/' ? '/index' : route
        await writeFile('dist' + path + '.html', render(template, route, story, fingerprint))
        urls.push('  <url><loc>' + origin + route + '</loc></url>')
      }
      await writeFile('dist/sitemap.xml', [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls, '</urlset>', '',
      ].join('\n'))
      await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n')
      await copyFile('THIRD_PARTY_NOTICES.txt', 'dist/THIRD_PARTY_NOTICES.txt')
      await copyFile('LICENSE', 'dist/LICENSE.txt')
      await writeChecksums()

      // cf consumes Build Output. Pages uses dist/ directly.
      const root = process.cwd()
      const { worker, settings } = InputConfigSchema.parse(config)
      await cleanBuildOutputDir(root)
      await writeRootConfig(root, settings, { mode: 'production', isPreview: false })
      await writeWorkerConfig({ root, config: worker })
      await writeAssets({ root, sourceDirectory: resolve('dist') })
    },
  }],
})
