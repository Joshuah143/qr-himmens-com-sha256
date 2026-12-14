import { contactText, urlText, wifiText } from './content'
import { encode, pngImage, svgImage, type SymbolImage, type ErrorCorrection } from './qr'
import { origin, pages, type Route } from './pages'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const field = (id: string) => byId<HTMLInputElement>(id)
const value = (id: string) => byId<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id).value
const button = (id: string) => byId<HTMLButtonElement>(id)
const web = /^https?:$/.test(location.protocol)
const form = byId<HTMLFormElement>('generator')
const tabs = [...form.querySelectorAll<HTMLAnchorElement>('[role=tab]')]
const preview = document.querySelector<SVGSVGElement>('#preview')!
const enlarged = byId<HTMLDialogElement>('large')
let active = tabs[0]
let current: SymbolImage | null = null
let timer: number

function notify(text: string) {
  window.clearTimeout(timer)
  byId('message').textContent = text
  timer = window.setTimeout(() => { byId('message').textContent = '' }, 3500)
}

function payload() {
  const fields = byId(active.getAttribute('aria-controls')!).querySelectorAll<HTMLInputElement>('input, textarea')
  for (const input of fields) {
    if (!input.disabled && input.value.length > 7089) throw new RangeError('Data too long')
  }
  switch (active.id) {
    case 'url-tab': return urlText(value('url'))
    case 'text-tab': return value('text')
    case 'wifi-tab': return wifiText(value('ssid'), value('security'), value('password'), field('hidden').checked)
    default: return contactText(value('first'), value('last'), value('phone'), value('email'), value('org'), value('website'))
  }
}

function update() {
  button('clear').hidden = !value('url')
  const open = value('security') === 'nopass'
  field('password').disabled = open
  byId('wifi-note').hidden = byId('password-field').hidden = open
  current = null
  let problem = ''
  try {
    const data = payload()
    if (data) current = encode(data, value('ecc') as ErrorCorrection)
  } catch (error) {
    problem = error instanceof RangeError
      ? 'Too much data. Shorten the content or lower error correction in Advanced settings.'
      : error instanceof Error ? error.message : 'Check your input.'
  }
  byId('problem').textContent = problem
  byId('empty').hidden = !!current
  byId('empty').textContent = problem ? 'Check your input to preview a code' : 'Enter your content to preview a code'
  preview.toggleAttribute('hidden', !current)
  preview.querySelector('path')!.setAttribute('d', current?.path ?? '')
  if (current) preview.setAttribute('viewBox', `0 0 ${current.size} ${current.size}`)
  for (const id of ['png', 'svg', 'copy', 'expand']) button(id).disabled = !current
}

function selectTab(next: HTMLAnchorElement) {
  active = next
  for (const tab of tabs) {
    const selected = tab === next
    tab.setAttribute('aria-selected', String(selected))
    tab.tabIndex = selected ? 0 : -1
    byId(tab.getAttribute('aria-controls')!).hidden = !selected
  }
  concealPassword()
  update()
}

// Only fixed tool paths go into history. Payloads never leave the form.
function showTab(next: HTMLAnchorElement, push = true) {
  const target = next.getAttribute('href')!
  const route = target.split('#')[0] as Route
  if (push && web && location.pathname + location.hash !== target) {
    history.pushState(null, '', target)
  }
  const page = pages[route]
  document.body.dataset.page = route
  document.title = page.title
  document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href = origin + route
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name=description], meta[property="og:description"], meta[name="twitter:description"]')) {
    meta.content = page.description
  }
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[property="og:title"], meta[name="twitter:title"]')) {
    meta.content = page.title
  }
  document.querySelector<HTMLMetaElement>('meta[property="og:url"]')!.content = origin + route
  selectTab(next)
}

function fromLocation() {
  const path = web ? location.pathname.replace(/\.html$|\/$/, '') || '/' : document.body.dataset.page!
  const page = pages[path as Route] ?? pages['/']
  showTab(byId<HTMLAnchorElement>((location.hash === '#plain-text' ? 'text' : page.tab) + '-tab'), false)
}

window.addEventListener('popstate', () => {
  if (location.hash !== '#faq') fromLocation()
})
document.addEventListener('click', event => {
  const tab = (event.target as Element).closest<HTMLAnchorElement>('[role=tab], .wordmark')
  if (!tab || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  showTab(tab.classList.contains('wordmark') ? tabs[0] : tab)
})

tabs.forEach((tab, i) => {
  tab.onkeydown = event => {
    const index = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1, ' ': i }[event.key]
    if (index === undefined) return
    event.preventDefault()
    const next = tabs[(index + tabs.length) % tabs.length]
    showTab(next)
    next.focus()
  }
})

form.onsubmit = event => event.preventDefault()
form.oninput = update
field('url').onfocus = () => {
  if (value('url') === field('url').defaultValue) field('url').select()
}
button('clear').onclick = () => {
  field('url').value = ''
  field('url').focus()
  update()
}

function concealPassword() {
  field('password').type = 'password'
  button('reveal').textContent = 'Show'
}
button('reveal').onclick = () => {
  if (field('password').type === 'text') return concealPassword()
  field('password').type = 'text'
  button('reveal').textContent = 'Hide'
}
field('security').onchange = concealPassword

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

button('png').onclick = async () => {
  if (!current) return
  try {
    download(await pngImage(current, Number(value('resolution'))), 'qr-code.png')
  } catch {
    notify('Could not create PNG. Try a smaller resolution.')
  }
}
button('svg').onclick = () => {
  if (current) download(new Blob([svgImage(current)], { type: 'image/svg+xml' }), 'qr-code.svg')
}
button('copy').onclick = async () => {
  if (!current) return
  try {
    // Pass the promise immediately to preserve Safari's user activation.
    await navigator.clipboard.write([new ClipboardItem({
      'image/png': pngImage(current, Number(value('resolution'))),
    })])
    notify('QR image copied')
  } catch {
    notify('Clipboard unavailable. Download the PNG instead.')
  }
}

button('expand').onclick = () => {
  if (!current) return
  const svg = enlarged.querySelector('svg[role=img]')!
  svg.setAttribute('viewBox', preview.getAttribute('viewBox')!)
  svg.querySelector('path')!.setAttribute('d', current.path)
  enlarged.showModal()
}
enlarged.querySelector('button')!.onclick = () => enlarged.close()
enlarged.onclick = event => {
  if (event.target !== enlarged) return
  const r = enlarged.getBoundingClientRect()
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) {
    enlarged.close()
  }
}
enlarged.onclose = () => enlarged.querySelector('svg[role=img] path')!.removeAttribute('d')

// Drop drafts before a browser can retain this document in its back/forward cache.
window.addEventListener('pagehide', () => {
  enlarged.close()
  form.reset()
  concealPassword()
  update()
})

fromLocation()
