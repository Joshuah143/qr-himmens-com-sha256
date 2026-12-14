// Executed in a separate local test document. The iframe loads the built assets.
const report = document.querySelector('#report')
const frame = document.querySelector('iframe')
const log = message => { report.textContent += '\n' + message }
function assert(ok, message) {
  if (!ok) throw new Error(message)
}

async function loadFrame(source) {
  const loaded = new Promise(resolve => { frame.onload = resolve })
  frame.srcdoc = source
  await loaded
}

async function run() {
  const mismatch = html.replace(/(<script [^>]*integrity="sha256-)[^"]+/, '$1' + 'A'.repeat(43) + '=')
  await loadFrame(mismatch)
  assert(!frame.contentDocument.querySelector('#preview path').hasAttribute('d'), 'Incorrect script hash accepted')
  await loadFrame(html)
  const win = frame.contentWindow
  const doc = win.document
  const el = id => doc.getElementById(id)
  const click = id => el(id).click()
  function input(id, value) {
    el(id).value = value
    el(id).dispatchEvent(new win.Event('input', { bubbles: true }))
  }
  await doc.fonts.ready
  assert(el('preview').querySelector('path').getAttribute('d'), 'Initial preview did not render')
  assert(win.getComputedStyle(el('generator')).display === 'grid', 'Production stylesheet did not load')
  log('PASS  wrong script hash blocked, production script and stylesheet accepted')
  const requests = []
  function network() { requests.push('request'); throw new Error('Unexpected network access') }
  win.fetch = win.XMLHttpRequest.prototype.open = win.navigator.sendBeacon = network
  win.addEventListener('securitypolicyviolation', e => requests.push(e.blockedURI))
  win.performance.clearResourceTimings()

  // Capture the exact Blob handed to each download link.
  let save
  const urls = new Map()
  const create = win.URL.createObjectURL.bind(win.URL)
  win.URL.createObjectURL = blob => {
    const url = create(blob)
    urls.set(url, blob)
    return url
  }
  win.HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return win.HTMLElement.prototype.click.call(this)
    save(urls.get(this.href))
  }
  async function download(type) {
    assert(!el(type).disabled, 'Disabled ' + type + ' button: ' + el('problem').textContent)
    const done = new Promise(resolve => { save = resolve })
    click(type)
    return done
  }
  async function rasterize(blob, renderWidth) {
    const image = new Image()
    const url = URL.createObjectURL(blob)
    image.src = url
    await image.decode()
    const width = renderWidth ?? image.naturalWidth
    if (!renderWidth) assert(width === image.naturalHeight, 'Image is not square')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = width
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0, width, width)
    URL.revokeObjectURL(url)
    return ctx.getImageData(0, 0, width, width)
  }
  async function decode(blob, expected, type) {
    const { data: rgba, width } = await rasterize(blob)
    if (type === 'png') assert(width === Number(el('resolution').value), 'PNG resolution')
    const size = el('preview').viewBox.baseVal.width
    const border = Math.floor(width / size) * 4
    for (let offset = 0; offset < rgba.length; offset += 4) {
      const color = rgba[offset]
      if ((color !== 0 && color !== 255) || rgba[offset + 1] !== color || rgba[offset + 2] !== color || rgba[offset + 3] !== 255) {
        throw new Error('Unexpected color or opacity in ' + type)
      }
      if (color === 0) {
        const x = offset / 4 % width
        const y = Math.floor(offset / 4 / width)
        assert(x >= border && y >= border && x < width - border && y < width - border, 'Quiet zone')
      }
    }
    const result = jsQR(rgba, width, width)
    assert(result?.data === expected, 'Round trip failed for ' + type + ' at ' + width + 'px, ' + expected.length + ' characters')
  }
  async function roundTrip(expected, name) {
    for (const type of ['png', 'svg']) await decode(await download(type), expected, type)
    log('PASS  PNG and SVG · ' + name)
  }

  await roundTrip('https://example.com', 'sample')
  input('url', 'https://')
  assert(el('svg').disabled && el('png').disabled && el('copy').disabled && el('problem').textContent, 'Invalid input left an export active')
  const url = 'https://example.org/' + 'x'.repeat(1000)
  input('ecc', 'L')
  input('url', url)
  await roundTrip(url, 'long URL')
  input('ecc', 'M')
  el('url-tab').focus()
  function key(key) {
    doc.activeElement.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true }))
  }
  key('ArrowRight')
  assert(doc.activeElement === el('text-tab') && !el('text-panel').hidden, 'Arrow navigation')
  const text = '  First line\n你好，世界 · café · 👩🏿‍🚀  '
  input('text', text)
  input('resolution', '512')
  await roundTrip(text, 'whitespace, Chinese, emoji, accents')
  click('expand')
  assert(el('large').open && doc.activeElement === el('large').querySelector('button'), 'Dialog focus')
  el('large').querySelector('button').click()
  assert(!el('large').open, 'Dialog close')

  let copied
  win.ClipboardItem = class { constructor(items) { copied = items['image/png'] } }
  Object.defineProperty(win.navigator, 'clipboard', { value: { write: async () => {} } })
  click('copy')
  await decode(await copied, text, 'png')
  log('PASS  copy image payload and preview dialog')
  input('text', 'x'.repeat(2332))
  assert(el('png').disabled && el('problem').textContent, 'Overflow')
  input('text', 'x'.repeat(2331))
  input('resolution', '1024')
  await roundTrip('x'.repeat(2331), 'maximum byte capacity at M')

  click('wifi-tab')
  input('ssid', 'Home;:,\\')
  input('password', 'test",;:秘密')
  click('hidden')
  await roundTrip('WIFI:T:WPA;S:Home\\;\\:\\,\\\\;P:test\\"\\,\\;\\:秘密;H:true;;', 'Wi-Fi with escaped fields')
  input('security', 'nopass')
  await roundTrip('WIFI:T:nopass;S:Home\\;\\:\\,\\\\;H:true;;', 'open network excludes password')
  el('wifi-tab').focus()
  key('End')
  assert(doc.activeElement === el('vcard-tab'), 'End key')
  input('first', 'Sam')
  input('last', 'Chen')
  input('org', 'Notes, Inc.')
  input('ecc', 'H')
  await roundTrip('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Chen;Sam;;;\r\nFN:Sam Chen\r\nORG:Notes\\, Inc.\r\nEND:VCARD\r\n', 'vCard')

  for (const width of [320, 375, 390, 430, 600, 740, 768, 900, 1024, 1280, 1440]) {
    frame.width = width
    for (const name of ['wifi', 'vcard', 'text', 'url']) {
      click(name + '-tab')
      assert(doc.querySelector('h1').textContent === 'QR Codes should be free.', 'Hero changed on ' + name)
      for (const open of [false, true]) {
        doc.querySelector('#generator details').open = open
        assert(doc.documentElement.scrollWidth <= width, name + ' overflow at ' + width)
        const h1 = doc.querySelector('h1')
        const lines = h1.offsetHeight / parseFloat(win.getComputedStyle(h1).lineHeight)
        assert(lines < (width <= 740 ? 2.2 : 1.2), 'Heading wraps at ' + width + ' on ' + name)
        const box = el('paper').getBoundingClientRect()
        assert(Math.abs(box.width - box.height) <= 1, 'Preview distorted at ' + width)
      }
    }
  }
  log('PASS  11 widths × 4 tools × 2 settings states')
  const examples = doc.querySelector('.logo-examples')
  examples.closest('details').querySelector('summary').click()
  const codes = examples.querySelectorAll('svg')
  assert(codes.length === 2, 'Expected both logo examples')
  for (const width of [320, 1280]) {
    frame.width = width
    assert(doc.documentElement.scrollWidth <= width, 'Logo examples overflow at ' + width)
    for (const svg of codes) {
      const box = svg.getBoundingClientRect()
      assert(box.width > 0 && box.width === box.height, 'Logo example hidden or distorted')
      const source = new XMLSerializer().serializeToString(svg)
      const blob = new Blob([source], { type: 'image/svg+xml' })
      const pixels = await rasterize(blob, Math.round(box.width))
      const result = jsQR(pixels.data, pixels.width, pixels.height)
      assert(result?.data === 'https://example.com', 'Logo example failed to scan at ' + pixels.width + 'px')
    }
  }
  log('PASS  both FAQ logo examples decode at mobile and desktop sizes')
  const resources = win.performance.getEntriesByType('resource').map(entry => entry.name)
  requests.push(...resources.filter(name => /^(?:https?|wss?):/.test(name)))
  assert(requests.length === 0, 'Requests: ' + requests.join(', '))
  log('PASS  no network requests during generation, copying, export and FAQ use')
  win.dispatchEvent(new win.Event('pagehide'))
  assert(!el('password').value && !el('ssid').value && !el('first').value && !el('text').value, 'Draft cleanup')
  assert(el('url').value === 'https://example.com', 'URL cleanup')
  log('PASS  no drafts retained on page exit')
  log('All checks passed')
  document.title = 'PASS · QR browser tests'
}
run().catch(error => {
  document.title = 'FAIL · ' + error.message
  log('FAIL  ' + error.message + '\n' + error.stack)
})
