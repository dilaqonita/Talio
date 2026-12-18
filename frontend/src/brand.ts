// brand.ts — bentuk logo Talio (lengkung + buku terbuka + bintang), dipakai di SVG dan canvas.
// Koordinat dalam kotak 76,48 sampai 336,324 (sama dengan public/logo.svg). Path ke-2 adalah halaman berwarna terang.

export const LOGO_PATHS = [
  'M88 288V150C88 96 148 64 205 58 262 64 322 96 322 150v22h-36v-16c0-38-38-56-81-60-43 4-77 22-77 60v126c24 2 46 12 58 30-16-14-46-22-98-24z',
  'M186 300c14-38 50-74 138-88v-26c-78 4-124 42-138 114z',
  'M188 312c18-44 58-74 136-82v42c-62-2-110 12-136 40z',
  'M205 125c3 18 9 24 27 27-18 3-24 9-27 27-3-18-9-24-27-27 18-3 24-9 27-27z',
]
export const LOGO_BOX = { x: 76, y: 48, w: 260, h: 276 }
