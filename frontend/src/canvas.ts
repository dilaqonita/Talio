// canvas.ts — bantuan kecil untuk menggambar kartu & ringkasan ke <canvas>.
import { LOGO_BOX, LOGO_PATHS } from './brand'

// Gambar logo Talio dengan tinggi h, pojok kiri atas di (x, y).
export function drawLogo(g: CanvasRenderingContext2D, x: number, y: number, h: number, ink: string, page: string) {
  const k = h / LOGO_BOX.h
  g.save()
  g.translate(x - LOGO_BOX.x * k, y - LOGO_BOX.y * k)
  g.scale(k, k)
  LOGO_PATHS.forEach((d, i) => {
    g.fillStyle = i === 1 ? page : ink
    g.fill(new Path2D(d))
  })
  g.restore()
}

// Potong teks dengan "…" supaya tidak melewati lebar yang tersedia.
export function fit(g: CanvasRenderingContext2D, text: string, width: number) {
  if (g.measureText(text).width <= width) return text
  let t = text
  while (t.length > 1 && g.measureText(t + '…').width > width) t = t.slice(0, -1)
  return t.trimEnd() + '…'
}
