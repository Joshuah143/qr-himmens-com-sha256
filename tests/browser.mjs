import { cp, mkdir, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

// Run directly from disk without a server, network access, or the system clipboard.
const read = path => readFile(path, 'utf8')
let app = await read('dist/index.html')
// Local file URLs can be opaque origins. Keep SRI enabled and give the browser
// the original script and stylesheet bytes as data URLs in the test frame.
for (const [url, file, ext] of app.matchAll(/\.\/(assets\/[^"]+\.(js|css))"/g)) {
  const bytes = await readFile('dist/' + file)
  const type = ext === 'js' ? 'text/javascript' : 'text/css'
  app = app.replace(url, 'data:' + type + ';base64,' + bytes.toString('base64') + '"')
  if (ext === 'css') {
    // A data URL has no base directory for the stylesheet's relative font URL.
    const font = app.match(/as="font" href="\.\/([^"]+)"/)[1]
    const woff = (await readFile('dist/' + font)).toString('base64')
    const rule = bytes.toString().match(/@font-face\s*{[^}]*}/)[0]
    app = app.replace('</head>', '<style>' + rule.replace(/url\([^)]+\)/, 'url(data:font/woff2;base64,' + woff + ')') + '</style></head>')
  }
}
const decoder = await read('tests/vendor/jsQR.mjs')
const suite = await read('tests/suite.js')
const dir = 'test-results/browser'
await mkdir(dir, { recursive: true })
await cp('dist', dir, { recursive: true })
const fixture = pathToFileURL(dir + '/tests.html')
await writeFile(fixture, `<!doctype html>
<meta charset="utf-8"><title>QR browser tests</title>
<pre id="report">Running…</pre>
<iframe title="Production app" width="1200" height="900"></iframe>
<script type="module">
const html = ${JSON.stringify(app).replaceAll('<', '\\u003c')};
${decoder.replace('export default', 'const jsQR =')}
${suite}
</script>`)

if (process.argv.includes('--prepare')) {
  console.log('Open in a browser:', fixture.href)
} else {
  const executable = process.env.CHROME_BIN ?? (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome')
  const profile = await mkdtemp(tmpdir() + '/qr-test-')
  const chrome = spawn(executable, [
    '--headless', '--disable-background-networking', '--no-first-run',
    '--user-data-dir=' + profile, '--remote-debugging-pipe', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const closed = once(chrome, 'close')
  // Chrome's virtual clock can expire while a canvas is still encoding its PNG.
  // Use a private pipe and wait for the suite's completion marker in real time.
  let remaining = ''
  let nextId = 0
  let sessionId
  const pending = new Map()
  const requests = []
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (remaining + chunk).split('\0')
    remaining = messages.pop()
    for (const message of messages) {
      const { id, result, error, method, params } = JSON.parse(message)
      if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) {
        requests.push(params.request.url)
      }
      if (!pending.has(id)) continue
      const { resolve, reject } = pending.get(id)
      pending.delete(id)
      if (error) reject(new Error(error.message))
      else resolve(result)
    }
  })
  function send(method, params = {}) {
    const id = ++nextId
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      chrome.stdio[3].write(JSON.stringify({ id, sessionId, method, params }) + '\0')
    })
  }
  async function run() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const session = await send('Target.attachToTarget', { targetId, flatten: true })
    sessionId = session.sessionId
    await send('Network.enable')
    await send('Page.navigate', { url: fixture.href })
    let report = ''
    const deadline = Date.now() + 80000
    while (Date.now() < deadline) {
      await delay(200)
      const { result } = await send('Runtime.evaluate', {
        expression: 'document.querySelector("#report")?.textContent', returnByValue: true,
      })
      report = result.value ?? ''
      if (/All checks passed|FAIL  /.test(report)) break
    }
    if (!report.includes('All checks passed')) throw new Error(report || 'Chrome did not complete the tests')
    if (requests.length) throw new Error('Unexpected network requests: ' + requests.length)
    console.log(report)
  }
  const timeout = setTimeout(() => chrome.kill(), 90000)
  try {
    await Promise.race([run(), closed.then(() => { throw new Error('Chrome exited before the suite completed') })])
  } finally {
    clearTimeout(timeout)
    chrome.kill()
    await closed.catch(() => {})
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}
