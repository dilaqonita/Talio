// api.ts — semua komunikasi ke server Go lewat sini.

export type Status = 'wishlist' | 'reading' | 'done' | 'dnf'

export interface Book {
  id: number
  title: string
  authors: string
  coverUrl: string
  totalPages: number
  isbn: string
  description: string
  publisher: string
  categories: string
  language: string
  publishedYear: number
  source: string
  sourceId: string
  readLink: string
  freeToRead: boolean
  status: Status
  currentPage: number
  startedAt: string
  finishedAt: string
  rating: number
  review: string
  wishNote: string
  readPos: string
  updatedAt: string
}

export interface Me {
  id: number
  name: string
  email: string
  year: number
  goal: number
  needsGoal: boolean
  aiEnabled: boolean
}

export interface Session {
  id: number
  bookId: number
  date: string
  startPage: number
  endPage: number
  minutes: number
}

export interface Quote {
  id: number
  bookId: number
  page: number
  text: string
  createdAt: string
  bookTitle?: string
  authors?: string
  coverUrl?: string
}

export interface DayPages {
  date: string
  pages: number
}

export interface Streak {
  current: number
  best: number
  bestStart: string
  bestEnd: string
  readToday: boolean
}

export interface BookDetail {
  book: Book
  sessions: Session[]
  quotes: Quote[]
  week: DayPages[]
  pace: number
  dayNumber: number
  eta: string
  rest: number
  shelfIds: number[]
  uploadId: number
  uploadFormat: '' | 'pdf' | 'epub'
}

export interface ShelfItem {
  id: number
  kind: 'book' | 'mush' | 'vase' | 'candle'
  book?: { id: number; title: string; authors: string; coverUrl: string; totalPages: number; status: Status }
}

export interface Shelf {
  id: number
  name: string
  kind: 'reading' | 'wishlist' | 'done' | 'custom'
  items: ShelfItem[]
  books: number
}

export interface SearchResult {
  source: string
  sourceId: string
  title: string
  authors: string
  coverUrl: string
  totalPages: number
  publishedYear: number
  isbn: string
  language: string
  categories: string
  publisher: string
  freeToRead: boolean
  readLink: string
  inLibrary: number
}

export interface Upload {
  id: number
  bookId: number
  filename: string
  format: 'pdf' | 'epub'
  size: number
  createdAt: string
  title: string
  authors: string
  coverUrl: string
  pages: number
  current: number
  readPos: string
}

export interface UploadResult {
  uploadId: number
  format: 'pdf' | 'epub'
  book: Book
  steps: { file: boolean; isbn: string; openLibrary: boolean; ai: boolean }
  needsCover: boolean
}

export interface Home {
  reading: Book[]
  next: Book[]
  wishCount: number
  week: DayPages[]
  streak: Streak
  goal: { year: number; target: number; done: number }
  genres: { done: number; target: number }
}

export interface Stats {
  year: number
  finished: number
  goal: number
  months: { count: number; covers: string[] }[]
  ratingAvg: number
  ratings: number[]
  genres: { name: string; count: number }[]
  streak: Streak
  heat: DayPages[]
}

export interface CalEntry {
  bookId: number
  title: string
  coverUrl: string
  pages: number
  finished: boolean
}

export interface Calendar {
  month: string
  today: string
  days: Record<string, CalEntry[]>
}

export interface Wrapped {
  year: number
  finished: number
  goal: number
  pages: number
  monthPages: number[]
  bestMonth: number
  favorite: Book | null
  topAuthors: { name: string; count: number }[]
  topGenres: { name: string; count: number }[]
  bestStreak: { days: number; start: string; end: string }
  fastest: { title: string; days: number } | null
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} }
  if (body instanceof FormData || body instanceof Blob) {
    init.body = body
  } else if (body !== undefined) {
    init.body = JSON.stringify(body)
    ;(init.headers as Record<string, string>)['Content-Type'] = 'application/json'
  }
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new ApiError(0, 'Tidak bisa terhubung ke server.')
  }
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const msg = (data as { error?: string })?.error || 'Terjadi kesalahan.'
    if (res.status === 401 && !url.startsWith('/api/auth')) {
      window.dispatchEvent(new Event('sesi-habis'))
    }
    throw new ApiError(res.status, msg)
  }
  return data as T
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
  text: async (url: string) => {
    const res = await fetch(url, { credentials: 'same-origin' })
    if (!res.ok) throw new ApiError(res.status, 'Teks buku tidak bisa diambil.')
    return res.text()
  },
}

// ---------- Bantuan tanggal (selalu waktu lokal, bukan UTC) ----------

export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
export const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

export function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function today(): string {
  return ymd(new Date())
}

// Jumlah hari dari a sampai b, termasuk kedua ujungnya (minimal 1).
export function daysInclusive(a: string, b: string): number {
  if (!a || !b) return 1
  return Math.max(1, Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000) + 1)
}

export function shortDate(s: string): string {
  if (!s) return ''
  const d = parseDate(s)
  return `${d.getDate()} ${BLN[d.getMonth()]}`
}

export function fmtNum(n: number): string {
  return n.toLocaleString('id-ID')
}

export function firstAuthor(a: string): string {
  return a.split(',')[0].trim()
}
