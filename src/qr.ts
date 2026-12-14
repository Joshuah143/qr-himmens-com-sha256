import { qrcodegen } from './vendor/qrcodegen.ts'

const { QrCode, QrSegment } = qrcodegen
const { LOW, MEDIUM, QUARTILE, HIGH } = QrCode.Ecc
const levels = { L: LOW, M: MEDIUM, Q: QUARTILE, H: HIGH }
const margin = 4

export type ErrorCorrection = keyof typeof levels

export function encode(text: string, correction: ErrorCorrection) {
  if (!text) throw new Error('Enter content first.')
  if (text.length > 7089) throw new RangeError('Data too long')
  const segments = QrSegment.makeSegments(text)
  // UTF-8 ECI. Pure ASCII retains the full numeric/alphanumeric/byte capacities.
  if (/[^\x00-\x7f]/.test(text)) segments.unshift(QrSegment.makeEci(26))
  const qr = QrCode.encodeSegments(segments, levels[correction], 1, 40, -1, false)
  const size = qr.size + margin * 2
  let path = ''
  for (let y = 0; y < qr.size; y++) {
    let x = 0
    while (x < qr.size) {
      if (!qr.getModule(x, y)) {
        x++
        continue
      }
      const start = x
      while (x < qr.size && qr.getModule(x, y)) x++
      const width = x - start
      path += `M${start + margin} ${y + margin}h${width}v1h-${width}z`
    }
  }
  return { size, path }
}

export type SymbolImage = ReturnType<typeof encode>

export function svgImage({ size, path }: SymbolImage): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 16}" height="${size * 16}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
}

export function pngImage({ size, path }: SymbolImage, pixels: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = pixels
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, pixels, pixels)
  const scale = Math.floor(pixels / size)
  const pad = Math.floor((pixels - size * scale) / 2)
  ctx.setTransform(scale, 0, 0, scale, pad, pad)
  ctx.fillStyle = 'black'
  ctx.fill(new Path2D(path))
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create PNG.')), 'image/png')
  })
}
