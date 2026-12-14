import { cp, mkdir, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

// Run directly from disk without a server, network access, or the system clipboard.
const read = path => readFile(path, 'utf8')
const app = await read('dist/index.html')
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
  try {
    const { stdout, stderr, error, signal } = spawnSync(executable, [
      '--headless', '--disable-background-networking', '--no-first-run',
      '--user-data-dir=' + profile, '--virtual-time-budget=60000', '--dump-dom', fixture.href,
    ], { encoding: 'utf8', timeout: 90000, maxBuffer: 4000000 })
    if (error) throw error
    if (signal) throw new Error('Chrome exited with ' + signal + '. Use --prepare to run in a browser window.')
    const result = stdout.match(/<pre id="report">([\s\S]*?)<\/pre>/)?.[1]
    if (!result?.includes('All checks passed')) throw new Error(result || stderr || 'Chrome did not complete the tests')
    console.log(result)
  } finally {
    await rm(profile, { recursive: true, force: true })
  }
}
