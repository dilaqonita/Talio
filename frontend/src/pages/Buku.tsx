import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, HARI, parseDate, shortDate, type Book, type BookDetail, type Quote, type Session, type Shelf, type Status } from '../api'
import { Back, Cover, Maskot, Sheet, Spinner, useToast } from '../components/ui'

type SheetState =
  | { t: 'log'; minutes?: number; page?: number }
  | { t: 'quote'; quote?: Quote }
  | { t: 'sessions' }
  | { t: 'session'; s: Session }
  | { t: 'shelves' }
  | { t: 'edit' }
  | { t: 'delete' }
  | null

const STATUS_LABEL: Record<Status, string> = { wishlist: 'Wishlist', reading: 'Sedang dibaca', done: 'Selesai', dnf: 'Berhenti dibaca' }

export default function Buku() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const [d, setD] = useState<BookDetail | null>(null)
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState<SheetState>(null)
  const toast = useToast()
  const nav = useNavigate()

  const load = useCallback(async () => {
    try {
      setD(await api.get<BookDetail>(`/api/books/${id}`))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [id])
  useEffect(() => { load() }, [load])

  // ?catat=1 dan ?kutipan=1 dari Beranda langsung membuka panelnya.
  useEffect(() => {
    if (!d) return
    if (params.get('catat')) setSheet({ t: 'log', minutes: Number(params.get('menit')) || undefined, page: Number(params.get('hal')) || undefined })
    else if (params.get('kutipan')) setSheet({ t: 'quote' })
    else if (params.get('catatan')) setSheet({ t: 'sessions' })
    if (params.size) setParams({}, { replace: true })
  }, [d, params, setParams])

  if (error) return <div className="page no-nav"><Back label="Rak" to="/rak" /><div className="err">{error}</div></div>
  if (!d) return <Spinner />

  const b = d.book
  const close = () => setSheet(null)
  const fail = (e: unknown) => toast((e as Error).message)
  const pct = b.totalPages ? Math.min(100, Math.round((b.currentPage / b.totalPages) * 100)) : 0
  const canRead = b.readLink.startsWith('gutenberg:') || d.uploadId > 0
  const maxWeek = Math.max(40, ...d.week.map((w) => w.pages))

  async function setStatus(status: Status) {
    try {
      await api.patch(`/api/books/${b.id}`, { status })
      await load()
    } catch (e) { fail(e) }
  }

  return (
    <div className="page no-nav narrow" style={{ gap: 18, padding: '18px 20px 32px' }}>
      <Back label="Rak" to="/rak" />

      <div className="row" style={{ gap: 16, alignItems: 'flex-end' }}>
        <Cover src={b.coverUrl} title={b.title} w={112} h={166} />
        <div className="stack" style={{ gap: 4, paddingBottom: 4 }}>
          <h1 className="h1" style={{ fontSize: 26, lineHeight: 1.1 }}>{b.title}</h1>
          <div className="muted" style={{ fontSize: 14 }}>{b.authors}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 8, lineHeight: 1.5 }}>
            <b style={{ color: 'var(--ink)' }}>{STATUS_LABEL[b.status]}</b>
            {b.status === 'reading' && b.startedAt && <><br />Mulai {shortDate(b.startedAt)}<br />Hari ke-{d.dayNumber}</>}
            {b.status === 'done' && b.finishedAt && <><br />{shortDate(b.finishedAt)}{b.rating > 0 && <><br /><span style={{ color: 'var(--gold)', fontSize: 15 }}>{'★'.repeat(b.rating)}</span></>}</>}
          </div>
        </div>
      </div>

      {b.status === 'reading' && (
        <div style={{ background: '#fff', borderRadius: 20, padding: 18 }} className="stack">
          <div className="between" style={{ alignItems: 'baseline' }}>
            <div className="num" style={{ fontSize: 38 }}>{b.totalPages ? `${pct}%` : `hal. ${b.currentPage}`}</div>
            {b.totalPages > 0 && <div className="muted" style={{ fontSize: 14 }}>Hal. <b style={{ color: 'var(--ink)' }}>{b.currentPage}</b> dari {b.totalPages}</div>}
          </div>
          {b.totalPages > 0 ? (
            <>
              <div className="bar" style={{ height: 10, background: 'var(--acc-tint)' }}><i style={{ width: `${pct}%`, background: 'var(--acc)' }} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginTop: 6 }}>
                <Tile bg="var(--acc-tint)" fg="var(--acc)" label="Sisa" value={`${d.rest}`} unit="hal" />
                <Tile bg="#FFE6D6" fg="#9A3A0B" label="Per hari" value={d.pace ? `±${d.pace}` : '–'} unit={d.pace ? 'hal' : ''} />
                <Tile bg="#F3E4C8" fg="#7A4E12" label="Tamat" value={d.eta ? shortDate(d.eta) : '–'} />
              </div>
            </>
          ) : (
            <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setSheet({ t: 'edit' })}>Isi jumlah halaman untuk melihat prediksi tamat</button>
          )}
        </div>
      )}

      {b.status === 'reading' && (
        <>
          <div className="row">
            <button className="btn" style={{ flex: 2 }} onClick={() => setSheet({ t: 'log' })}>Catat bacaan hari ini</button>
            <Link className="btn ghost" style={{ flex: 1 }} to={`/buku/${b.id}/selesai`}>Selesai</Link>
          </div>
          <div className="row" style={{ marginTop: -8 }}>
            <Link className="btn soft" style={{ flex: 1, height: 48 }} to={`/fokus/${b.id}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M9 2h6" /></svg>
              Mode fokus
            </Link>
            {canRead && <Link className="btn soft" style={{ flex: 1, height: 48 }} to={`/baca/${b.id}`}>Buka bukunya</Link>}
          </div>
        </>
      )}

      {b.status === 'wishlist' && (
        <div className="row">
          <button className="btn" style={{ flex: 1 }} onClick={() => setStatus('reading')}>Mulai baca</button>
          {canRead && <Link className="btn ghost" style={{ flex: 1 }} to={`/baca/${b.id}`}>Buka bukunya</Link>}
        </div>
      )}
      {(b.status === 'done' || b.status === 'dnf') && (
        <div className="row">
          <Link className="btn ghost" style={{ flex: 1 }} to={`/buku/${b.id}/selesai`}>{b.status === 'done' ? 'Ubah rating & ulasan' : 'Tandai selesai'}</Link>
          <button className="btn soft" style={{ flex: 1 }} onClick={() => setStatus('reading')}>Baca lagi</button>
        </div>
      )}
      {b.status === 'done' && b.review && <div className="card" style={{ fontSize: 15 }}>{b.review}</div>}

      <BookFile d={d} canRead={canRead} onChange={load} />

      {d.sessions.length > 0 && (
        <div>
          <div className="between" style={{ marginBottom: 10 }}>
            <h2 className="h3">Minggu ini</h2>
            <button className="link-btn" style={{ fontSize: 13, minHeight: 36 }} onClick={() => setSheet({ t: 'sessions' })}>Ubah catatan</button>
          </div>
          <div style={{ background: '#fff', borderRadius: 16, padding: '14px 12px 10px', display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, alignItems: 'end', height: 150 }}>
            {d.week.map((w, i) => {
              const day = HARI[parseDate(w.date).getDay()].slice(0, 3)
              const today = i === 6
              return (
                <div key={w.date} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 4, height: '100%' }}>
                  <span style={{ fontSize: 11, fontWeight: 800 }}>{w.pages || ''}</span>
                  <div style={{ width: '100%', borderRadius: '8px 8px 4px 4px', height: Math.max(6, Math.round((w.pages / maxWeek) * 84)), background: w.pages === 0 ? '#EFE7DD' : today ? 'var(--flame)' : 'var(--acc-2)' }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: today ? '#C2410C' : 'var(--muted)' }}>{day}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div>
        <div className="between" style={{ marginBottom: 10 }}>
          <h2 className="h3">Kutipan favorit</h2>
          <button className="link-btn" style={{ fontSize: 13 }} onClick={() => setSheet({ t: 'quote' })}>+ Simpan kutipan</button>
        </div>
        <div className="stack">
          {d.quotes.map((q) => (
            <figure key={q.id} style={{ margin: 0, background: 'var(--acc)', color: '#fff', borderRadius: 18, padding: 18 }}>
              <blockquote style={{ margin: 0, fontWeight: 600, fontSize: 17, lineHeight: 1.45 }}>“{q.text}”</blockquote>
              <figcaption className="row" style={{ marginTop: 10, fontSize: 12, color: '#EED8D5', gap: 8 }}>
                <span style={{ flex: 1 }}>{q.page ? `Halaman ${q.page}` : 'Tanpa halaman'}</span>
                <button onClick={() => setSheet({ t: 'quote', quote: q })} style={{ border: 0, background: 'none', color: '#EED8D5', fontWeight: 800, fontSize: 13, minHeight: 40 }}>Ubah</button>
                <Link to={`/kutipan?id=${q.id}`} style={{ color: '#F5F0E8', fontWeight: 800, fontSize: 13, padding: '8px 0' }}>Jadikan kartu</Link>
              </figcaption>
            </figure>
          ))}
          {d.quotes.length === 0 && <div className="empty">Belum ada kutipan dari buku ini.</div>}
        </div>
      </div>

      <div className="stack" style={{ gap: 0, borderTop: '1px solid var(--line)' }}>
        <MenuRow label="Simpan ke rak" onClick={() => setSheet({ t: 'shelves' })} />
        <MenuRow label="Ubah detail buku" onClick={() => setSheet({ t: 'edit' })} />
        {b.status === 'reading' && <MenuRow label="Berhenti membaca buku ini" onClick={() => setStatus('dnf')} />}
        {b.status !== 'wishlist' && <MenuRow label="Pindahkan ke wishlist" onClick={() => setStatus('wishlist')} />}
      </div>
      <button className="link-btn" style={{ height: 48 }} onClick={() => setSheet({ t: 'delete' })}>Hapus buku ini</button>

      {sheet?.t === 'log' && <LogSheet book={b} minutes={sheet.minutes} startPage={sheet.page} onClose={close} onSaved={async (pages, streak, end) => {
        close()
        await load()
        toast(`Tersimpan! +${pages} halaman. Streak-mu ${streak} hari.`)
        if (b.totalPages && end >= b.totalPages) nav(`/buku/${b.id}/selesai`)
      }} />}
      {sheet?.t === 'quote' && <QuoteSheet bookId={b.id} quote={sheet.quote} page={b.currentPage} onClose={close} onDone={async (msg, undo) => { close(); await load(); toast({ text: msg, undo }) }} reload={load} />}
      {sheet?.t === 'sessions' && (
        <Sheet title="Catatan bacaan" onClose={close}>
          <div className="stack" style={{ gap: 0 }}>
            {d.sessions.map((s) => (
              <button key={s.id} onClick={() => setSheet({ t: 'session', s })} className="between" style={{ border: 0, borderBottom: '1px solid var(--line)', background: 'none', padding: '12px 0', textAlign: 'left' }}>
                <span><b>{shortDate(s.date)}</b><span className="muted" style={{ marginLeft: 8, fontSize: 14 }}>hal. {s.startPage} sampai {s.endPage}</span></span>
                <span className="acc" style={{ fontWeight: 800, fontSize: 14 }}>+{s.endPage - s.startPage}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet?.t === 'session' && <SessionSheet s={sheet.s} onClose={() => setSheet({ t: 'sessions' })} onDone={async (msg) => { close(); await load(); toast(msg) }} />}
      {sheet?.t === 'shelves' && <ShelvesSheet bookId={b.id} onClose={close} />}
      {sheet?.t === 'edit' && <EditSheet book={b} onClose={close} onSaved={async () => { close(); await load(); toast('Detail buku diperbarui.') }} />}
      {sheet?.t === 'delete' && (
        <Sheet title={`Hapus ${b.title}?`} onClose={close}>
          <div style={{ fontSize: 15 }}>
            Catatan halaman, {d.quotes.length} kutipan, dan riwayat bacaannya ikut terhapus{d.uploadId ? ', termasuk file yang kamu unggah' : ''}. Ini tidak bisa dibatalkan.
          </div>
          <div className="row">
            <button className="btn ghost" style={{ flex: 1 }} onClick={close}>Batal</button>
            <button className="btn" style={{ flex: 1 }} onClick={async () => {
              try {
                await api.del(`/api/books/${b.id}`)
                toast(`${b.title} dihapus.`)
                nav('/rak', { replace: true })
              } catch (e) { fail(e) }
            }}>Hapus</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

function Tile({ bg, fg, label, value, unit }: { bg: string; fg: string; label: string; value: string; unit?: string }) {
  return (
    <div style={{ background: bg, borderRadius: 14, padding: '10px 12px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: fg }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em', marginTop: 2 }}>{value} {unit && <span style={{ fontSize: 12, fontWeight: 700 }}>{unit}</span>}</div>
    </div>
  )
}

function MenuRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="between" style={{ border: 0, borderBottom: '1px solid var(--line)', background: 'none', padding: '14px 2px', fontWeight: 700, fontSize: 15 }}>
      {label}<span className="muted">›</span>
    </button>
  )
}

function LogSheet({ book, minutes, startPage, onClose, onSaved }: { book: Book; minutes?: number; startPage?: number; onClose: () => void; onSaved: (pages: number, streak: number, end: number) => void }) {
  const max = book.totalPages || 99999
  // Kosongkan tebakan: isi awal = halaman terakhir, angkanya langsung terpilih supaya tinggal diketik.
  const [page, setPage] = useState(Math.min(max, startPage && startPage > book.currentPage ? startPage : book.currentPage))
  const [min, setMin] = useState(minutes ?? 30)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const gain = page - book.currentPage
  const bump = (n: number) => setPage((p) => Math.max(book.currentPage, Math.min(max, p + n)))

  async function save() {
    if (gain <= 0) return
    setBusy(true)
    try {
      const r = await api.post<{ pages: number; streak: { current: number } }>(`/api/books/${book.id}/sessions`, { endPage: page, minutes: min })
      onSaved(r.pages, r.streak.current, page)
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Sheet title="Sampai halaman berapa?" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="stack" style={{ gap: 10 }}>
        <label className="row" style={{ gap: 10, height: 76, padding: '0 18px', borderRadius: 16, border: '2px solid var(--acc)', background: '#fff', cursor: 'text' }}>
          <span className="mono" style={{ fontSize: 13 }}>hal.</span>
          <input aria-label="Halaman terakhir yang dibaca" inputMode="numeric" autoFocus onFocus={(e) => e.target.select()}
            value={page || ''} onChange={(e) => setPage(Math.min(max, Number(e.target.value.replace(/\D/g, '')) || 0))}
            className="num" style={{ flex: 1, minWidth: 0, fontSize: 40, border: 0, background: 'transparent', outline: 'none', padding: 0 }} />
          {book.totalPages > 0 && <span className="muted" style={{ fontSize: 14, fontWeight: 700 }}>dari {book.totalPages}</span>}
        </label>
        <div className="between">
          <span style={{ fontSize: 13, color: gain > 0 ? 'var(--acc)' : 'var(--muted)', fontWeight: 700 }}>
            {gain > 0 ? `+${gain} halaman` : `terakhir tercatat hal. ${book.currentPage}`}
          </span>
          <div className="row" style={{ gap: 6 }}>
            {[-1, 1, 5, 10].map((n) => (
              <button type="button" key={n} onClick={() => bump(n)} aria-label={`${n > 0 ? 'Tambah' : 'Kurangi'} ${Math.abs(n)} halaman`}
                style={{ height: 36, minWidth: 44, padding: '0 10px', borderRadius: 10, border: '1px solid var(--line)', background: '#fff', fontWeight: 800, fontSize: 13 }}>{n > 0 ? `+${n}` : n}</button>
            ))}
          </div>
        </div>
      </form>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Berapa lama? <span className="muted" style={{ fontWeight: 500 }}>(opsional)</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {(minutes && ![15, 30, 45, 60].includes(minutes) ? [minutes, 15, 30, 60] : [15, 30, 45, 60]).map((m) => (
            <button key={m} onClick={() => setMin(min === m ? 0 : m)} style={{ height: 44, borderRadius: 12, fontSize: 13, fontWeight: 700, background: m === min ? 'var(--acc)' : '#fff', color: m === min ? '#fff' : 'var(--ink)', border: `1px solid ${m === min ? 'var(--acc)' : 'var(--line)'}` }}>{m} mnt</button>
          ))}
        </div>
      </div>
      <div className="row">
        <button className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Batal</button>
        <button className="btn" style={{ flex: 2 }} disabled={gain <= 0 || busy} onClick={save}>Simpan</button>
      </div>
    </Sheet>
  )
}

function SessionSheet({ s, onClose, onDone }: { s: Session; onClose: () => void; onDone: (msg: string) => void }) {
  const [date, setDate] = useState(s.date)
  const [start, setStart] = useState(String(s.startPage))
  const [end, setEnd] = useState(String(s.endPage))
  const toast = useToast()
  const ok = Number(end) > Number(start)
  return (
    <Sheet title={`Catatan ${shortDate(s.date)}`} onClose={onClose}>
      <div className="field"><label htmlFor="s-date">Tanggal</label><input id="s-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="grid2">
        <div className="field"><label htmlFor="s-start">Dari halaman</label><input id="s-start" className="input" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value.replace(/\D/g, ''))} /></div>
        <div className="field"><label htmlFor="s-end">Sampai halaman</label><input id="s-end" className="input" inputMode="numeric" value={end} onChange={(e) => setEnd(e.target.value.replace(/\D/g, ''))} /></div>
      </div>
      <div className="row">
        <button className="btn danger-outline" style={{ flex: 1 }} onClick={async () => {
          try { await api.del(`/api/sessions/${s.id}`); onDone('Catatan dihapus.') } catch (e) { toast((e as Error).message) }
        }}>Hapus</button>
        <button className="btn" style={{ flex: 2 }} disabled={!ok} onClick={async () => {
          try {
            await api.patch(`/api/sessions/${s.id}`, { date, startPage: Number(start), endPage: Number(end), minutes: s.minutes })
            onDone('Catatan diperbarui.')
          } catch (e) { toast((e as Error).message) }
        }}>Simpan</button>
      </div>
    </Sheet>
  )
}

function QuoteSheet({ bookId, quote, page, onClose, onDone, reload }: {
  bookId: number; quote?: Quote; page: number; onClose: () => void
  onDone: (msg: string, undo?: () => void) => void; reload: () => Promise<void>
}) {
  const [text, setText] = useState(quote?.text ?? '')
  const [pg, setPg] = useState(String(quote ? quote.page || '' : page || ''))
  const toast = useToast()
  const ok = text.trim().length > 0
  async function save() {
    try {
      if (quote) await api.patch(`/api/quotes/${quote.id}`, { text, page: Number(pg) || 0 })
      else await api.post(`/api/books/${bookId}/quotes`, { text, page: Number(pg) || 0 })
      onDone(quote ? 'Kutipan diperbarui.' : 'Kutipan tersimpan.')
    } catch (e) { toast((e as Error).message) }
  }
  async function remove() {
    if (!quote) return
    try {
      await api.del(`/api/quotes/${quote.id}`)
      onDone('Kutipan dihapus.', async () => {
        await api.post(`/api/books/${bookId}/quotes`, { text: quote.text, page: quote.page })
        await reload()
      })
    } catch (e) { toast((e as Error).message) }
  }
  return (
    <Sheet title={quote ? 'Ubah kutipan' : 'Kutipan baru'} onClose={onClose}>
      <div className="field">
        <label htmlFor="kutipan-teks">Kutipan</label>
        <textarea id="kutipan-teks" className="input" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Salin kalimat favoritmu" style={{ background: 'var(--bg)' }} />
      </div>
      <div className="field">
        <label htmlFor="kutipan-hal">Halaman</label>
        <input id="kutipan-hal" className="input" inputMode="numeric" value={pg} onChange={(e) => setPg(e.target.value.replace(/\D/g, ''))} style={{ width: 120, background: 'var(--bg)' }} />
      </div>
      <div className="row">
        {quote ? <button className="btn danger-outline" style={{ flex: 1 }} onClick={remove}>Hapus</button>
          : <button className="btn ghost" style={{ flex: 1 }} onClick={onClose}>Batal</button>}
        <button className="btn" style={{ flex: 2 }} disabled={!ok} onClick={save}>Simpan</button>
      </div>
    </Sheet>
  )
}

function ShelvesSheet({ bookId, onClose }: { bookId: number; onClose: () => void }) {
  const [shelves, setShelves] = useState<Shelf[] | null>(null)
  const toast = useToast()
  useEffect(() => {
    api.get<{ shelves: Shelf[] }>('/api/shelves').then((r) => setShelves(r.shelves.filter((s) => s.kind === 'custom'))).catch((e) => toast(e.message))
  }, [toast])
  async function toggle(s: Shelf) {
    const item = s.items.find((x) => x.book?.id === bookId)
    try {
      const next = item ? await api.del<Shelf>(`/api/shelf-items/${item.id}`) : await api.post<Shelf>(`/api/shelves/${s.id}/items`, { kind: 'book', bookId })
      setShelves((list) => list?.map((x) => (x.id === s.id ? next : x)) ?? null)
    } catch (e) { toast((e as Error).message) }
  }
  return (
    <Sheet title="Simpan ke rak" onClose={onClose}>
      <div className="muted" style={{ fontSize: 13 }}>Rak sedang dibaca, wishlist, dan sudah dibaca terisi otomatis dari status buku.</div>
      {shelves?.length === 0 && <div className="empty">Belum ada rak buatanmu. Buat di layar <Link to="/rak">Rak</Link>.</div>}
      <div className="stack" style={{ gap: 0 }}>
        {shelves?.map((s) => {
          const inside = s.items.some((x) => x.book?.id === bookId)
          return (
            <button key={s.id} onClick={() => toggle(s)} className="between" style={{ border: 0, borderBottom: '1px solid var(--line)', background: 'none', padding: '14px 2px', fontWeight: 700, fontSize: 15 }}>
              {s.name}
              <span style={{ width: 24, height: 24, borderRadius: 7, border: `2px solid ${inside ? 'var(--acc)' : 'var(--line)'}`, background: inside ? 'var(--acc)' : '#fff', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>{inside ? '✓' : ''}</span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}

function EditSheet({ book, onClose, onSaved }: { book: Book; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    title: book.title, authors: book.authors, publisher: book.publisher, totalPages: String(book.totalPages || ''),
    publishedYear: String(book.publishedYear || ''), language: book.language, categories: book.categories,
    coverUrl: book.coverUrl,
  })
  const toast = useToast()
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const fields: [keyof typeof f, string, boolean?][] = [
    ['title', 'Judul'], ['authors', 'Penulis'], ['publisher', 'Penerbit'], ['totalPages', 'Jumlah halaman', true],
    ['publishedYear', 'Tahun terbit', true], ['language', 'Bahasa'], ['categories', 'Genre'], ['coverUrl', 'Alamat gambar sampul'],
  ]
  async function save() {
    try {
      await api.patch(`/api/books/${book.id}`, { ...f, totalPages: Number(f.totalPages) || 0, publishedYear: Number(f.publishedYear) || 0 })
      onSaved()
    } catch (e) { toast((e as Error).message) }
  }
  return (
    <Sheet title="Ubah detail buku" onClose={onClose}>
      {fields.map(([k, label, num]) => (
        <div className="field" key={k}>
          <label htmlFor={`f-${k}`}>{label}</label>
          <input id={`f-${k}`} className="input" inputMode={num ? 'numeric' : undefined} value={f[k]} onChange={set(k)} style={{ background: 'var(--bg)', height: 48 }} />
        </div>
      ))}
      <button className="btn" disabled={!f.title.trim()} onClick={save}>Simpan</button>
    </Sheet>
  )
}

// Membaca buku berhak cipta di Talio: lampirkan file EPUB/PDF milik sendiri ke buku ini.
// Bisa diganti atau dilepas lagi; catatan baca tidak ikut terhapus.
function BookFile({ d, canRead, onChange }: { d: BookDetail; canRead: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const toast = useToast()
  const b = d.book
  const attached = d.uploadId > 0 && b.source !== 'upload'

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      await api.post(`/api/books/${b.id}/file`, fd)
      toast('File terlampir. Bukunya bisa dibaca di sini.')
      onChange()
    } catch (err) {
      toast((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function detach() {
    try {
      await api.del(`/api/uploads/${d.uploadId}`)
      setSure(false)
      onChange()
    } catch (err) {
      toast((err as Error).message)
    }
  }

  const input = <input type="file" accept=".epub,.pdf,application/epub+zip,application/pdf" hidden onChange={pick} disabled={busy} />

  if (attached) {
    return (
      <div className="card tight row" style={{ gap: 10 }}>
        <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>File {d.uploadFormat.toUpperCase()} terlampir</span>
        {sure ? (
          <>
            <button className="link-btn" style={{ fontSize: 13, color: 'var(--muted)' }} onClick={() => setSure(false)}>batal</button>
            <button className="link-btn" style={{ fontSize: 13 }} onClick={detach}>ya, lepas file</button>
          </>
        ) : (
          <>
            <label className="link-btn row" style={{ fontSize: 13, cursor: 'pointer' }}>{busy ? 'mengunggah…' : 'ganti'}{input}</label>
            <button className="link-btn" style={{ fontSize: 13 }} onClick={() => setSure(true)}>lepas</button>
          </>
        )}
      </div>
    )
  }
  if (canRead) return null
  return (
    <div className="card row" style={{ gap: 14, alignItems: 'center' }}>
      <Maskot pose="tumpuk" h={78} />
      <div className="stack" style={{ gap: 8, flex: 1 }}>
        <div>
          <div className="h3" style={{ fontSize: 16 }}>Baca di Talio</div>
          <div className="muted" style={{ fontSize: 13 }}>Lampirkan EPUB atau PDF milikmu.</div>
        </div>
        <label className="btn tint pill" style={{ height: 42, alignSelf: 'flex-start', cursor: busy ? 'default' : 'pointer' }}>
          {busy ? 'Mengunggah…' : 'Pilih file'}{input}
        </label>
      </div>
    </div>
  )
}
