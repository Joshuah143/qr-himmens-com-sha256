import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readFile, readdir } from 'node:fs/promises'
import { build } from 'vite'
import { urlText, wifiText, contactText } from '../src/content.ts'
import jsQR from './vendor/jsQR.mjs'

// Use the same compiler as production, including for Nayuki's TypeScript namespaces.
const bundle = await build({
  configFile: false,
  logLevel: 'silent',
  build: { write: false, lib: { entry: 'src/qr.ts', formats: ['es'] } },
})
const source = Buffer.from(bundle[0].output[0].code).toString('base64')
const { encode, svgImage } = await import('data:text/javascript;base64,' + source)

test('preserves URL spelling, Unicode and query strings, rejects unsafe or incomplete URLs', () => {
  for (const url of ['https://example.org', 'HTTP://例子.测试/路径?x=%26&v=水#test', 'http://[::1]:80']) {
    assert.equal(urlText(url), url)
  }
  for (const bad of ['https://', 'http:///test', 'a b', 'https://x/ a', 'javascript:alert(1)', 'ftp://example.org']) {
    assert.throws(() => urlText(bad))
  }
})

test('Wi-Fi delimiters, backslashes, hidden SSID, and no password leakage on open networks', () => {
  assert.equal(wifiText('Café;\\,:\"', 'WPA', 'test\\,;:"', true),
    String.raw`WIFI:T:WPA;S:Café\;\\\,\:\";P:test\\\,\;\:\";H:true;;`)
  assert.equal(wifiText('Airport', 'nopass', 'do-not-include', false), 'WIFI:T:nopass;S:Airport;;')
  assert.equal(wifiText(' ', 'WEP', ' x ', false), 'WIFI:T:WEP;S: ;P: x ;;')
  assert.throws(() => wifiText('X', 'WPA', '', false))
  assert.throws(() => wifiText('水'.repeat(11), 'WPA', '12345678', false))
})

test('contact records use CRLF, escaped values, and UTF-8-safe line folding', () => {
  const org = 'A;B,\\C\n' + '测试👋'.repeat(19)
  const card = contactText('Zoë', '李', '+1 555 0100', 'a@example.com', org, 'https://example.com')
  assert.ok(card.split('\r\n').every(line => Buffer.byteLength(line) <= 75))
  assert.equal(card.replaceAll('\r\n ', ''), [
    'BEGIN:VCARD', 'VERSION:3.0', 'N:李;Zoë;;;', 'FN:Zoë 李',
    'ORG:A\\;B\\,\\\\C\\n' + '测试👋'.repeat(19), 'TEL:+1 555 0100',
    'EMAIL:a@example.com', 'URL:https://example.com', 'END:VCARD', '',
  ].join('\r\n'))
  assert.throws(() => contactText('Jane', '', '', 'not-an-address', '', ''))
})

test('version 40 exact limits and one-character overflow at all levels', () => {
  for (const [level, byte, alpha, numeric] of [
    ['L', 2953, 4296, 7089], ['M', 2331, 3391, 5596],
    ['Q', 1663, 2420, 3993], ['H', 1273, 1852, 3057],
  ]) {
    for (const [character, max] of [['a', byte], ['A', alpha], ['0', numeric]]) {
      assert.equal(encode(character.repeat(max), level).size, 177 + 8)
      assert.throws(() => encode(character.repeat(max + 1), level), RangeError)
    }
  }
  assert.throws(() => encode('', 'M'))
  assert.throws(() => encode('a'.repeat(1_000_000), 'M'), RangeError)
})

test('independent decoding of SVG module runs including UTF-8 ECI and dense symbols', () => {
  for (const message of ['a', '  line 1\n行二 👩🏾‍💻 e\u0301  ', 'https://example.org/' + 'x'.repeat(1000), 'x'.repeat(2953)]) {
    const qr = encode(message, 'L')
    const svg = svgImage(qr)
    const dim = qr.size * 5
    const rgba = new Uint8ClampedArray(dim * dim * 4).fill(255)
    for (const [, x, y, length] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
      assert.ok(+x >= 4 && +y >= 4 && +x + +length <= qr.size - 4 && +y < qr.size - 4)
      for (let row = 5 * y; row < 5 * y + 5; row++) {
        for (let col = 5 * x; col < 5 * x + 5 * length; col++) {
          const offset = 4 * (row * dim + col)
          rgba.fill(0, offset, offset + 3)
        }
      }
    }
    const code = jsQR(rgba, dim, dim)
    assert.equal(code?.data, message)
    assert.deepEqual(code.binaryData, [...Buffer.from(message)])
    if (message.includes('行')) assert.equal(code.chunks[0].assignmentNumber, 26)
  }
})

test('indexable static pages, useful metadata and comparable Pages and Workers builds', async () => {
  const read = path => readFile('dist/' + path, 'utf8')
  const sitemap = await read('sitemap.xml')
  const story = (await readFile('why-i-made-this.txt', 'utf8')).trim().replace(/\s+/g, ' ')
  const titles = new Set()
  const descriptions = new Set()
  for (const [name, path, tab] of [['index', '/', 'url'], ['wifi', '/wifi', 'wifi'], ['vcard', '/vcard', 'vcard']]) {
    const html = await read(name + '.html')
    const url = 'https://qr.himmens.com' + path
    assert.equal(html, await readFile('.cloudflare/output/v0/workers/default/assets/' + name + '.html', 'utf8'))
    assert.ok(html.includes('<link rel="canonical" href="' + url + '">'))
    assert.ok(html.includes('property="og:url" content="' + url + '"'))
    assert.ok(html.includes('id="' + tab + '-tab" aria-selected="true"'))
    assert.ok(sitemap.includes('<loc>' + url + '</loc>'))
    assert.doesNotMatch(html, /{{|noindex|<script[^>]*src="https?:/)
    const note = html.match(/<\/form>\s*<section id="why"([\s\S]*?)<\/section>\s*<section id="faq"/)[1]
    assert.match(note, />Why I made this<\/h2>/)
    const paragraphs = [...note.matchAll(/<p>(.*?)<\/p>/gs)].map(match => match[1])
    assert.equal(paragraphs.join(' ').replace(/\s+/g, ' ')
      .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'), story)
    assert.ok(note.includes('href="https://www.iso.org/standard/83389.html"'))
    assert.ok(note.includes('href="https://www.qrcode.com/en/faq.html"'))
    assert.match(note, /href="https:\/\/github\.com\/Joshuah143\/qr-himmens-com"[^>]*>Open source on GitHub/)
    const faq = html.match(/<section id="faq"[\s\S]*?<\/section>/)[0]
    assert.equal(faq.match(/<summary>/g).length, 10)
    assert.match(faq, /Can I generate QR codes offline\?/)
    assert.ok(html.includes('<p class="promise">Free, no-logs, static QR code generator.</p>'))
    assert.match(faq, /Can I add a logo or image to the center of a QR code\?/)
    assert.equal(faq.match(/<svg role="img"/g).length, 2)
    assert.equal(html.match(/<h1>(.*?)<\/h1>/)[1].replace(/<[^>]*>/g, ''), 'QR Codes should be free.')
    const title = html.match(/<title>([^<]+)<\/title>/)[1]
    titles.add(title)
    descriptions.add(html.match(/name="description" content="([^"]+)"/)[1])
    if (name === 'index') assert.equal(title, 'Free QR Code Generator – No Signup, No Expiry | Himmens')
    for (const [, file] of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) await readFile('dist/' + file)
  }
  assert.equal(titles.size, 3)
  assert.equal(descriptions.size, 3)
  assert.equal(sitemap.match(/<loc>/g).length, 3)
  assert.match(await read('robots.txt'), /Allow: \/\nSitemap: https:\/\/qr\.himmens\.com\/sitemap.xml/)
  assert.match(await read('_headers'), /connect-src 'none'/)
  const png = await readFile('dist/preview.png')
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 630)
})

test('release checksums cover the complete build and match the integrity attributes and footer', async () => {
  const paths = (await readdir('dist', { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name !== 'SHA256SUMS.txt')
    .map(entry => join(entry.parentPath, entry.name).replaceAll('\\', '/').slice('dist/'.length))
    .sort()
  const sums = []
  const assets = new Map()
  for (const path of paths) {
    const data = await readFile('dist/' + path)
    const digest = createHash('sha256').update(data).digest()
    sums.push(digest.toString('hex') + '  ' + path)
    if (/\.(js|css)$/.test(path)) assets.set(path, digest)
  }
  assert.equal(assets.size, 2)
  for (const root of ['dist', '.cloudflare/output/v0/workers/default/assets']) {
    assert.equal(await readFile(root + '/SHA256SUMS.txt', 'utf8'), sums.join('\n') + '\n')
  }
  for (const page of ['index', 'wifi', 'vcard']) {
    const html = await readFile('dist/' + page + '.html', 'utf8')
    for (const [path, digest] of assets) {
      const tag = html.split('\n').find(line => line.includes('./' + path))
      assert.ok(tag.includes('integrity="sha256-' + digest.toString('base64') + '"'))
      if (path.endsWith('.js')) {
        const hex = digest.toString('hex')
        assert.ok(html.includes('href="./SHA256SUMS.txt" title="Generator SHA-256: ' + hex + '"'))
        assert.ok(html.includes('<code>' + hex.slice(0, 12) + '</code>'))
      }
    }
  }
})
