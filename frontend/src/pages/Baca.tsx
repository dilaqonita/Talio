import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ePub, { type Rendition } from 'epubjs'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { api, type BookDetail } from '../api'
import { Back, Maskot, Sheet, Spinner, useToast } from '../components/ui'

GlobalWorkerOptions.workerSrc = pdfWorker

// ---------- Pengaturan tampilan (disimpan di perangkat) ----------

type ThemeId = 'kertas' | 'sepia' | 'malam'
type FontId = 'literata' | 'jakarta'
interface Look { theme: ThemeId; size: number; font: FontId }

const THEMES: Record<ThemeId, { label: string; bg: string; fg: string; track: string; pdf: string }> = {
  kertas: { label: 'Kertas', bg: '#FBF8F1', fg: '#2A2420', track: '#E7DFD0', pdf: 'none' },
  sepia: { label: 'Sepia', bg: '#F1E4CC', fg: '#3B2A1A', track: '#DCCAA9', pdf: 'sepia(.35)' },
  malam: { label: 'Malam', bg: '#2B2220', fg: '#E6EEE8', track: '#4E403A', pdf: 'invert(.88) hue-rotate(180deg)' },
}
const FONTS: Record<FontId, { label: string; family: string }> = {
  literata: { label: 'Literata', family: "'Literata', serif" },
  jakarta: { label: 'Jakarta Sans', family: "'Plus Jakarta Sans', sans-serif" },
}
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Literata:opsz,wght@7..72,400;7..72,600&family=Plus+Jakarta+Sans:wght@400;600&display=swap'

function loadLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem('tampilanBaca') || '')
    if (v && THEMES[v.theme as ThemeId] && FONTS[v.font as FontId]) return v
  } catch { /* pakai bawaan */ }
  return { theme: 'kertas', size: 18, font: 'literata' }
}

interface Engine { next(): void; prev(): void }
interface Progress { cur: number; total: number; frac: number; pos: string }
type Report = (p: Progress) => void

// ---------- Halaman pembaca ----------

export default function Baca() {
  const { id } = useParams()
  const [d, setD] = useState<BookDetail | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [file, setFile] = useState<ArrayBuffer | null>(null)
  const [error, setError] = useState('')
  const [look, setLook] = useState<Look>(loadLook)
  const [sheet, setSheet] = useState(false)
  const [prog, setProg] = useState<Progress>({ cur: 0, total: 0, frac: 0, pos: '' })
  const [startedAt] = useState(() => Date.now())
  const [minutes, setMinutes] = useState(0)
  const engine = useRef<Engine | null>(null)
  const lastSaved = useRef('')
  const nav = useNavigate()
  const toast = useToast()

  // Muat data buku, lalu isinya sesuai sumbernya.
  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        const det = await api.get<BookDetail>(`/api/books/${id}`)
        if (off) return
        setD(det)
        if (det.uploadId) {
          const res = await fetch(`/api/uploads/${det.uploadId}/file`, { credentials: 'same-origin' })
          if (!res.ok) throw new Error('File bukunya tidak bisa dibuka.')
          const buf = await res.arrayBuffer()
          if (!off) setFile(buf)
        } else if (det.book.readLink.startsWith('gutenberg:')) {
          const t = await api.text(`/api/gutenberg/${det.book.readLink.slice(10)}`)
          if (!off) setText(t)
        } else {
          setError('Buku ini berhak cipta, jadi isinya tidak tersedia gratis. Lampirkan file EPUB atau PDF milikmu di halaman bukunya.')
        }
      } catch (e) {
        if (!off) setError((e as Error).message)
      }
    })()
    return () => { off = true }
  }, [id])

  useEffect(() => { localStorage.setItem('tampilanBaca', JSON.stringify(look)) }, [look])

  useEffect(() => {
    const t = window.setInterval(() => setMinutes(Math.floor((Date.now() - startedAt) / 60000)), 15000)
    return () => window.clearInterval(t)
  }, [startedAt])

  // Simpan posisi baca sebentar setelah berpindah halaman.
  const savePos = useCallback(async (pos: string) => {
    if (!d || !pos || pos === lastSaved.current) return
    lastSaved.current = pos
    await api.patch(`/api/books/${d.book.id}`, { readPos: pos }).catch(() => {})
  }, [d])
  useEffect(() => {
    if (!prog.pos) return
    const t = window.setTimeout(() => savePos(prog.pos), 1500)
    return () => window.clearTimeout(t)
  }, [prog.pos, savePos])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); engine.current?.next() }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); engine.current?.prev() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const report = useCallback<Report>((p) => setProg(p), [])

  const t = THEMES[look.theme]
  const kind = d?.uploadFormat || (text !== null ? 'text' : '')

  // Halaman buku (cetak) yang sedang dibaca. Layar ponsel lebih kecil dari halaman buku,
  // jadi untuk teks & EPUB posisinya diubah ke nomor halaman buku supaya sama dengan tracker.
  const total = d ? (kind === 'pdf' ? prog.total : d.book.totalPages || prog.total) : 0
  const page = !d || !prog.total ? 0
    : kind === 'pdf' || !d.book.totalPages ? prog.cur
    : Math.min(total, Math.max(1, Math.ceil(prog.frac * total)))

  // ---------- Tracker otomatis ----------
  // Setiap pindah halaman (setelah benar-benar membalik, bukan hanya membuka) dan setiap menit,
  // halaman & lama membaca dikirim ke server dan digabung ke catatan hari ini.
  const firstPos = useRef('')
  const turned = useRef(false)
  const sentAt = useRef(startedAt)
  const startPage = useRef(-1)
  useEffect(() => {
    if (!prog.pos) return
    if (!firstPos.current) firstPos.current = prog.pos
    else if (prog.pos !== firstPos.current) turned.current = true
  }, [prog.pos])
  useEffect(() => { if (d && startPage.current < 0) startPage.current = d.book.currentPage }, [d])

  const progressBody = useCallback(() => {
    const m = Math.floor((Date.now() - sentAt.current) / 60000)
    sentAt.current += m * 60000
    return { page: turned.current ? page : 0, minutes: m }
  }, [page])
  const sendProgress = useCallback(async () => {
    if (!d) return null
    const body = progressBody()
    if (!body.page && !body.minutes) return null
    return api.post<{ book: BookDetail['book']; logged: boolean }>(`/api/books/${d.book.id}/progress`, body).catch(() => null)
  }, [d, progressBody])

  useEffect(() => {
    if (!turned.current || !page) return
    const t = window.setTimeout(sendProgress, 2000)
    return () => window.clearTimeout(t)
  }, [page, sendProgress])
  useEffect(() => {
    const t = window.setInterval(sendProgress, 60000)
    return () => window.clearInterval(t)
  }, [sendProgress])
  // Tab ditutup atau aplikasi ditinggal: kirim lewat sendBeacon supaya tetap sampai.
  useEffect(() => {
    if (!d) return
    const flush = () => {
      if (document.visibilityState !== 'hidden') return
      const body = progressBody()
      if (body.page || body.minutes) navigator.sendBeacon(`/api/books/${d.book.id}/progress`, new Blob([JSON.stringify(body)], { type: 'application/json' }))
      if (prog.pos) navigator.sendBeacon(`/api/books/${d.book.id}/pos`, new Blob([JSON.stringify({ readPos: prog.pos })], { type: 'application/json' }))
    }
    document.addEventListener('visibilitychange', flush)
    return () => document.removeEventListener('visibilitychange', flush)
  }, [d, progressBody, prog.pos])

  async function leave() {
    if (!d) return nav(-1)
    await savePos(prog.pos)
    const r = await sendProgress()
    const now = r?.book.currentPage ?? 0
    if (r?.logged && now > startPage.current) {
      toast({ text: `Tercatat sampai hal. ${now}`, action: { label: 'ubah', run: () => nav(`/buku/${d.book.id}?catatan=1`) } })
    }
    nav(`/buku/${d.book.id}`, { replace: true })
  }

  if (error) {
    return (
      <div className="page no-nav">
        <Back label="Kembali" />
        <Maskot pose="bingung" h={140} style={{ alignSelf: 'center' }} />
        <div className="err">{error}</div>
        {d && <Link className="btn" to={`/buku/${d.book.id}`}>Ke halaman buku</Link>}
      </div>
    )
  }
  if (!d || (!text && !file)) return <div style={{ minHeight: '100vh', background: t.bg }}><Spinner /></div>

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: t.bg, color: t.fg }}>
      {/* Kolom baca dibatasi supaya baris tidak terlalu panjang di layar lebar. */}
      <div style={{ position: 'relative', height: '100%', maxWidth: 760, margin: '0 auto' }}>
      <div style={{ height: 60, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', position: 'relative', zIndex: 3 }}>
        <button aria-label="Kembali" onClick={leave} style={{ width: 44, height: 44, border: 0, background: 'none', color: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <div style={{ flex: 1, fontSize: 13, fontWeight: 700, opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.book.title}</div>
      </div>

      <div style={{ position: 'absolute', top: 60, left: 0, right: 0, bottom: 96 }}>
        {kind === 'text' && text && <TextReader text={text} look={look} initial={d.book.readPos} engine={engine} report={report} />}
        {kind === 'epub' && file && <EpubReader data={file} look={look} initial={d.book.readPos} engine={engine} report={report} />}
        {kind === 'pdf' && file && <PdfReader data={file} look={look} initial={d.book.readPos} engine={engine} report={report} />}
      </div>

      {kind !== 'pdf' && (
        <>
          <button aria-label="Halaman sebelumnya" onClick={() => engine.current?.prev()} style={{ position: 'absolute', left: 0, top: 60, bottom: 96, width: '30%', border: 0, background: 'transparent', zIndex: 2 }} />
          <button aria-label="Halaman berikutnya" onClick={() => engine.current?.next()} style={{ position: 'absolute', right: 0, top: 60, bottom: 96, width: '70%', border: 0, background: 'transparent', zIndex: 2 }} />
        </>
      )}

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 96, padding: '16px 20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', zIndex: 3, background: t.bg }}>
        <div style={{ height: 4, borderRadius: 9, background: t.track }}>
          <div style={{ width: `${Math.round(prog.frac * 100)}%`, height: '100%', borderRadius: 9, background: 'var(--flame)' }} />
        </div>
        <div className="between" style={{ fontSize: 13, fontWeight: 700 }}>
          {kind === 'pdf' ? (
            <span className="row" style={{ gap: 4 }}>
              <button aria-label="Halaman sebelumnya" onClick={() => engine.current?.prev()} style={pdfNav(t.track)}>‹</button>
              Hal. {page} / {total}
              <button aria-label="Halaman berikutnya" onClick={() => engine.current?.next()} style={pdfNav(t.track)}>›</button>
            </span>
          ) : (
            <span>{page ? `Hal. ${page} / ${total}` : 'Menghitung halaman…'}</span>
          )}
          <span style={{ opacity: 0.65 }}>{minutes} mnt membaca</span>
          <button onClick={() => setSheet(true)} aria-label="Pengaturan tampilan" style={{ width: 44, height: 36, borderRadius: 10, border: 0, fontSize: 15, fontWeight: 800, background: 'var(--acc)', color: '#fff' }}>Aa</button>
        </div>
      </div>

      {sheet && (
        <Sheet title="Tampilan" onClose={() => setSheet(false)}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {(Object.keys(THEMES) as ThemeId[]).map((k) => (
              <button key={k} onClick={() => setLook({ ...look, theme: k })} aria-pressed={k === look.theme}
                style={{ height: 52, borderRadius: 12, fontSize: 14, fontWeight: 700, background: THEMES[k].bg, color: THEMES[k].fg, border: `2px solid ${k === look.theme ? 'var(--acc)' : 'var(--line)'}` }}>{THEMES[k].label}</button>
            ))}
          </div>
          <div className="row">
            <button onClick={() => setLook({ ...look, size: Math.max(14, look.size - 1) })} aria-label="Huruf lebih kecil" style={sizeBtn}>A−</button>
            <div style={{ flex: 1, textAlign: 'center', fontSize: 14, fontWeight: 700 }}>{kind === 'pdf' ? `Perbesar ${Math.round((look.size / 18) * 100)}%` : `Ukuran ${look.size}`}</div>
            <button onClick={() => setLook({ ...look, size: Math.min(kind === 'pdf' ? 36 : 26, look.size + 1) })} aria-label="Huruf lebih besar" style={{ ...sizeBtn, fontSize: 19 }}>A+</button>
          </div>
          {kind !== 'pdf' && (
            <div className="grid2" style={{ gap: 8 }}>
              {(Object.keys(FONTS) as FontId[]).map((k) => (
                <button key={k} onClick={() => setLook({ ...look, font: k })} aria-pressed={k === look.font}
                  style={{ height: 48, borderRadius: 12, fontSize: 15, fontFamily: FONTS[k].family, background: k === look.font ? 'var(--acc-tint)' : '#fff', border: `2px solid ${k === look.font ? 'var(--acc)' : 'var(--line)'}` }}>{FONTS[k].label}</button>
              ))}
            </div>
          )}
        </Sheet>
      )}
      </div>
    </div>
  )
}

const sizeBtn = { width: 52, height: 48, borderRadius: 12, border: '1px solid var(--line)', background: '#fff', fontSize: 15, fontWeight: 800 } as const
const pdfNav = (track: string) => ({ width: 36, height: 36, borderRadius: 10, border: `1px solid ${track}`, background: 'transparent', color: 'inherit', fontSize: 18, fontWeight: 800 })

interface ReaderProps { look: Look; initial: string; engine: MutableRefObject<Engine | null>; report: Report }

// ---------- Teks polos (Project Gutenberg), dipotong per halaman dengan kolom CSS ----------

const GAP = 56

function TextReader({ text, look, initial, engine, report }: ReaderProps & { text: string }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(0)
  const frac = useRef(initial.startsWith('t:') ? Number(initial.slice(2)) || 0 : 0)
  // Sebelum halaman selesai diukur, posisi tersimpan jangan ditimpa dengan halaman 1.
  const ready = useRef(false)

  const blocks = useMemo(() => text.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^\[Illustration/i.test(p)).map((p) => {
    const one = p.replace(/\s*\n\s*/g, ' ')
    const head = one.length < 80 && /^(chapter|bab|book|part|volume|stave|letter)\b/i.test(one)
    return { head, text: one }
  }), [text])

  // Ukur ulang saat ukuran layar, huruf, atau isi berubah; posisi baca tetap di bagian yang sama.
  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !inner.current) return
      const width = box.current.clientWidth - 56
      setW(width)
      // Tunggu dua frame: lebar kolom baru dipakai browser setelah React merender ulang.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!inner.current || width <= 0) return
        const n = Math.max(1, Math.round((inner.current.scrollWidth + GAP) / (width + GAP)))
        setPages(n)
        setPage(Math.min(n - 1, Math.round(frac.current * (n - 1))))
        ready.current = true
      }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [look.size, look.font, blocks])

  useEffect(() => {
    engine.current = {
      next: () => setPage((p) => Math.min(pages - 1, p + 1)),
      prev: () => setPage((p) => Math.max(0, p - 1)),
    }
  }, [pages, engine])

  useEffect(() => {
    if (!ready.current) return
    const f = pages > 1 ? page / (pages - 1) : 0
    frac.current = f
    report({ cur: page + 1, total: pages, frac: f, pos: `t:${f.toFixed(5)}` })
  }, [page, pages, report])

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, padding: '10px 28px 0', overflow: 'hidden' }}>
      <div ref={inner} style={{
        height: '100%', columnWidth: w || undefined, columnGap: GAP, columnFill: 'auto',
        transform: `translateX(${-page * (w + GAP)}px)`, fontFamily: FONTS[look.font].family, fontSize: look.size, lineHeight: 1.7,
      }}>
        {blocks.map((b, i) => b.head
          ? <h2 key={i} style={{ breakBefore: i ? 'column' : 'auto', margin: '0 0 18px', fontFamily: "'Fraunces', serif", fontWeight: 600, fontSize: 26, lineHeight: 1.15 }}>{b.text}</h2>
          : <p key={i} style={{ margin: '0 0 1em', textAlign: 'left' }}>{b.text}</p>)}
      </div>
    </div>
  )
}

// ---------- EPUB (epub.js) ----------

function EpubReader({ data, look, initial, engine, report }: ReaderProps & { data: ArrayBuffer }) {
  const el = useRef<HTMLDivElement>(null)
  const rend = useRef<Rendition | null>(null)
  const toast = useToast()

  useEffect(() => {
    if (!el.current) return
    const book = ePub(data)
    const r = book.renderTo(el.current, { width: '100%', height: '100%', spread: 'none', flow: 'paginated' } as never)
    rend.current = r
    let ready = false
    r.hooks.content.register((c: { addStylesheet: (s: string) => Promise<boolean> }) => c.addStylesheet(FONT_CSS))
    r.on('relocated', (loc: { start: { cfi: string; location: number; displayed: { page: number; total: number } } }) => {
      if (ready) {
        report({ cur: loc.start.location + 1, total: book.locations.length(), frac: book.locations.percentageFromCfi(loc.start.cfi), pos: loc.start.cfi })
      } else {
        report({ cur: 0, total: 0, frac: 0, pos: loc.start.cfi })
      }
    })
    r.display(initial.startsWith('epubcfi') ? initial : undefined).catch(() => r.display())
    book.ready.then(() => book.locations.generate(1600)).then(() => {
      ready = true
      void r.reportLocation()
    }).catch(() => toast('Sebagian isi EPUB tidak terbaca.'))
    engine.current = { next: () => void r.next(), prev: () => void r.prev() }
    return () => {
      engine.current = null
      r.destroy()
      book.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  useEffect(() => {
    const r = rend.current
    if (!r) return
    const t = THEMES[look.theme]
    r.themes.override('color', t.fg, true)
    r.themes.override('background', t.bg, true)
    r.themes.override('font-family', FONTS[look.font].family, true)
    r.themes.override('line-height', '1.7', true)
    r.themes.fontSize(`${look.size}px`)
  }, [look])

  return <div ref={el} style={{ position: 'absolute', inset: '10px 20px 0' }} />
}

// ---------- PDF (pdf.js) ----------

function PdfReader({ data, look, initial, engine, report }: ReaderProps & { data: ArrayBuffer }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(() => (initial.startsWith('p:') ? Number(initial.slice(2)) || 1 : 1))
  const [width, setWidth] = useState(0)
  const toast = useToast()

  useEffect(() => {
    // pdf.js memindahkan buffernya ke worker, jadi kirim salinannya.
    const task = getDocument({ data: data.slice(0) })
    task.promise.then(setDoc).catch(() => toast('PDF tidak bisa dibuka.'))
    return () => { void task.destroy() }
  }, [data, toast])

  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => box.current && setWidth(box.current.clientWidth))
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!doc) return
    const n = doc.numPages
    if (page > n) setPage(n)
    engine.current = {
      next: () => setPage((p) => Math.min(n, p + 1)),
      prev: () => setPage((p) => Math.max(1, p - 1)),
    }
    report({ cur: Math.min(page, n), total: n, frac: n > 1 ? (page - 1) / (n - 1) : 1, pos: `p:${page}` })
    box.current?.scrollTo(0, 0)
  }, [doc, page, engine, report])

  useEffect(() => {
    if (!doc || !width || !canvas.current) return
    let off = false
    let task: { cancel: () => void; promise: Promise<void> } | null = null
    doc.getPage(Math.min(page, doc.numPages)).then((p) => {
      if (off || !canvas.current) return
      const base = p.getViewport({ scale: 1 })
      const zoom = look.size / 18
      const css = ((width - 24) / base.width) * zoom
      const dpr = window.devicePixelRatio || 1
      const vp = p.getViewport({ scale: css * dpr })
      const c = canvas.current
      c.width = Math.floor(vp.width)
      c.height = Math.floor(vp.height)
      c.style.width = `${Math.floor(vp.width / dpr)}px`
      c.style.height = `${Math.floor(vp.height / dpr)}px`
      task = p.render({ canvas: c, viewport: vp })
      task.promise.catch(() => {})
    })
    return () => { off = true; task?.cancel() }
  }, [doc, page, width, look.size])

  // Geser kiri/kanan untuk pindah halaman.
  const touch = useRef(0)
  return (
    <div ref={box}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touch.current
        if (Math.abs(dx) > 60 && (look.size <= 18 || box.current?.scrollLeft === 0)) (dx < 0 ? engine.current?.next() : engine.current?.prev())
      }}
      style={{ position: 'absolute', inset: 0, overflow: 'auto', padding: '6px 12px' }}>
      {!doc && <Spinner />}
      <canvas ref={canvas} style={{ display: 'block', margin: '0 auto', filter: THEMES[look.theme].pdf, boxShadow: '0 4px 16px rgba(0,0,0,.12)' }} />
    </div>
  )
}
