import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, BLN, daysInclusive, parseDate, shortDate, today, type Book, type BookDetail } from '../api'
import { Back, Cover, Spinner, useToast } from '../components/ui'

const WORDS = ['', 'Kurang cocok', 'Lumayan', 'Bagus', 'Bagus banget', 'Favorit sepanjang masa']

export default function Selesai() {
  const { id } = useParams()
  const [d, setD] = useState<BookDetail | null>(null)
  const [nth, setNth] = useState(0)
  const [rating, setRating] = useState(0)
  const [review, setReview] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState(today())
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const nav = useNavigate()

  useEffect(() => {
    api.get<BookDetail>(`/api/books/${id}`).then((r) => {
      setD(r)
      setRating(r.book.rating || 5)
      setReview(r.book.review)
      setStart(r.book.startedAt || today())
      if (r.book.finishedAt) setEnd(r.book.finishedAt)
    }).catch((e) => toast(e.message))
  }, [id, toast])

  // Urutan buku ini di antara buku yang selesai pada tahun tanggal selesainya.
  useEffect(() => {
    const y = end.slice(0, 4)
    api.get<Book[]>('/api/books?status=done').then((list) => {
      setNth(list.filter((b) => b.finishedAt.startsWith(y) && String(b.id) !== id).length + 1)
    }).catch(() => {})
  }, [id, end])

  if (!d) return <Spinner />
  const b = d.book
  const days = daysInclusive(start, end)
  const pages = b.totalPages || b.currentPage
  const endD = parseDate(end)

  async function save() {
    setBusy(true)
    try {
      await api.patch(`/api/books/${b.id}`, { status: 'done', rating, review, startedAt: start, finishedAt: end })
      toast(`${b.title} masuk rak sudah dibaca.`)
      nav(`/buku/${b.id}`, { replace: true })
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="page no-nav narrow" style={{ padding: '18px 20px 24px', minHeight: '100vh' }}>
      <Back label="Kembali" />

      <div className="row" style={{ gap: 18 }}>
        <div style={{ position: 'relative', flex: 'none' }}>
          <div style={{ transform: 'rotate(-4deg)' }}><Cover src={b.coverUrl} title={b.title} w={104} h={156} /></div>
          <div aria-hidden="true" style={{
            position: 'absolute', right: -18, bottom: -10, width: 66, height: 66, borderRadius: '50%', border: '2px solid var(--acc)',
            background: 'var(--acc-tint)', color: '#7A4E12', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
            fontSize: 10, fontWeight: 800, lineHeight: 1.2, transform: 'rotate(12deg)',
          }}>SELESAI<br />{endD.getDate()} {BLN[endD.getMonth()].toUpperCase()}</div>
        </div>
        <div>
          {nth > 0 && <div className="mono acc">buku ke-{nth} {end.slice(0, 4) === String(new Date().getFullYear()) ? 'tahun ini' : `tahun ${end.slice(0, 4)}`}</div>}
          <h1 className="h1" style={{ marginTop: 4, fontSize: 28, lineHeight: 1.1 }}>{b.title}, tamat!</h1>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {[[days, 'hari'], [pages, 'halaman'], [days ? Math.round(pages / days) : 0, 'hal/hari']].map(([v, l]) => (
          <div key={l} style={{ background: '#fff', borderRadius: 14, padding: 12, textAlign: 'center' }}>
            <div className="num" style={{ fontSize: 28 }}>{v}</div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{l}</div>
          </div>
        ))}
      </div>

      <div className="grid2">
        <label className="field" style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 12, padding: '8px 12px', gap: 0 }}>
          <span className="muted" style={{ fontSize: 11, fontWeight: 600 }}>Mulai {shortDate(start)}</span>
          <input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} aria-label="Tanggal mulai" style={{ border: 0, background: 'none', padding: 0, fontSize: 15, fontWeight: 700 }} />
        </label>
        <label className="field" style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 12, padding: '8px 12px', gap: 0 }}>
          <span className="muted" style={{ fontSize: 11, fontWeight: 600 }}>Selesai {shortDate(end)}</span>
          <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} aria-label="Tanggal selesai" style={{ border: 0, background: 'none', padding: 0, fontSize: 15, fontWeight: 700 }} />
        </label>
      </div>

      <div style={{ background: '#fff', borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Seberapa suka kamu?</div>
        <div role="radiogroup" aria-label="Rating" className="row" style={{ gap: 4 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={n === rating} aria-label={`${n} bintang`} onClick={() => setRating(n)}
              style={{ width: 48, height: 48, border: 0, background: 'transparent', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true" style={n <= rating ? { fill: '#F59E0B', stroke: '#D97706' } : { fill: 'none', stroke: '#CFCFC8' }}>
                <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </button>
          ))}
        </div>
        <div style={{ fontWeight: 800, fontSize: 18, color: '#B4410A', minHeight: 28 }}>{WORDS[rating]}</div>
      </div>

      <div className="field">
        <label htmlFor="ulasan">Satu kalimat tentang buku ini <span style={{ fontWeight: 500 }}>(opsional)</span></label>
        <textarea id="ulasan" className="input" rows={2} value={review} onChange={(e) => setReview(e.target.value)} placeholder="Misalnya: bikin pengin balik ke masa sekolah." />
      </div>

      <button className="btn" style={{ marginTop: 'auto' }} disabled={busy} onClick={save}>Simpan ke rak sudah dibaca</button>
    </div>
  )
}
