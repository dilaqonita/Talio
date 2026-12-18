import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, firstAuthor, type Book, type SearchResult } from '../api'
import { Cover, Maskot, useToast } from '../components/ui'

const CHIPS: { id: string; label: string; params: string }[] = [
  { id: 'all', label: 'Semua', params: '' },
  { id: 'free', label: 'Baca gratis', params: '&free=1' },
  { id: 'id', label: 'Indonesia', params: '&lang=ind' },
  { id: 'en', label: 'Inggris', params: '&lang=eng' },
  { id: 'fiksi', label: 'Fiksi', params: '&subject=fiction' },
  { id: 'nonfiksi', label: 'Nonfiksi', params: '&subject=nonfiction' },
  { id: 'belajar', label: 'Belajar', params: '&subject=textbooks' },
]

const LANG: Record<string, string> = { ind: 'Indonesia', eng: 'Inggris', fre: 'Prancis', ger: 'Jerman', spa: 'Spanyol', jpn: 'Jepang', dut: 'Belanda' }

export default function Cari() {
  const [q, setQ] = useState('')
  const [chip, setChip] = useState('all')
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [trending, setTrending] = useState<SearchResult[]>([])
  const [free, setFree] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [added, setAdded] = useState<Record<string, number>>({})
  const toast = useToast()
  const nav = useNavigate()
  const reqId = useRef(0)

  useEffect(() => {
    api.get<SearchResult[]>('/api/trending').then(setTrending).catch(() => {})
    api.get<SearchResult[]>('/api/free').then(setFree).catch(() => {})
  }, [])

  // Cari otomatis 450 ms setelah berhenti mengetik.
  useEffect(() => {
    const query = q.trim()
    if (query.length < 2) {
      setResults(null)
      setError('')
      return
    }
    const id = ++reqId.current
    const t = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const params = CHIPS.find((c) => c.id === chip)?.params ?? ''
        const r = await api.get<SearchResult[]>(`/api/search?q=${encodeURIComponent(query)}${params}`)
        if (id === reqId.current) setResults(r)
      } catch (e) {
        if (id === reqId.current) setError((e as Error).message)
      } finally {
        if (id === reqId.current) setLoading(false)
      }
    }, 450)
    return () => window.clearTimeout(t)
  }, [q, chip])

  async function add(r: SearchResult, status: 'wishlist' | 'reading', thenRead = false) {
    try {
      const b = await api.post<Book>('/api/books', { ...r, status })
      setAdded((a) => ({ ...a, [r.source + r.sourceId]: b.id }))
      if (thenRead) {
        nav(`/baca/${b.id}`)
        return
      }
      toast({
        text: status === 'wishlist' ? `${b.title} masuk wishlist` : `${b.title} masuk rak sedang dibaca`,
        undo: async () => {
          await api.del(`/api/books/${b.id}`)
          setAdded((a) => ({ ...a, [r.source + r.sourceId]: 0 }))
        },
      })
    } catch (e) {
      toast((e as Error).message)
    }
  }

  // Tanpa kata kunci: chip "Baca gratis" menampilkan semua buku yang bisa dibaca penuh di Talio.
  const freeMode = !results && chip === 'free'
  const list = results ?? (freeMode ? free : trending)
  const heading = results ? (loading ? 'Mencari…' : `${results.length} hasil`) : freeMode ? 'Bisa dibaca penuh di Talio' : trending.length ? 'Populer minggu ini' : ''

  return (
    <div className="page" style={{ padding: '24px 20px 110px' }}>
      <h1 className="h1" style={{ fontSize: 30, lineHeight: 1.1 }}>Cari buku</h1>

      <label style={{ display: 'flex', alignItems: 'center', gap: 12, height: 58, padding: '0 18px', background: '#fff', border: '1px solid var(--line)', borderRadius: 16 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B625A" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ flex: 'none' }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input id="cari" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Judul, penulis, atau ISBN" aria-label="Cari judul, penulis, atau ISBN"
          style={{ flex: 1, border: 0, background: 'transparent', outline: 'none', height: '100%' }} autoFocus />
        {loading && <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2.5 }} />}
      </label>
      <Link to="/unggah" className="row mono" style={{ marginTop: -6, gap: 6, fontSize: 12, minHeight: 32, color: 'var(--acc)' }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
        unggah epub / pdf milikmu
      </Link>

      <div className="scroll-x" role="group" aria-label="Saring" style={{ margin: '0 -20px', padding: '0 20px' }}>
        {CHIPS.map((c) => (
          <button key={c.id} onClick={() => setChip(c.id)} style={{
            flex: 'none', height: 40, padding: '0 16px', borderRadius: 999, fontSize: 14, fontWeight: 600,
            background: chip === c.id ? 'var(--acc)' : '#fff', color: chip === c.id ? '#fff' : 'var(--ink)', border: `1px solid ${chip === c.id ? 'var(--acc)' : 'var(--line)'}`,
          }}>{c.label}</button>
        ))}
      </div>

      {!results && !freeMode && free.length > 0 && (
        <section className="stack" style={{ gap: 12 }}>
          <div className="between">
            <h2 className="h2" style={{ fontSize: 20 }}>Baca langsung di Talio</h2>
            <button className="link-btn" style={{ fontSize: 13 }} onClick={() => setChip('free')}>lihat semua</button>
          </div>
          <div className="free-row">
            {free.slice(0, 10).map((r) => {
              const libId = added[r.source + r.sourceId] ?? r.inLibrary
              return (
                <button key={r.sourceId} onClick={() => (libId ? nav(`/baca/${libId}`) : add(r, 'reading', true))} aria-label={`Baca ${r.title}`}
                  style={{ flex: 'none', width: 96, border: 0, background: 'none', padding: 0, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Cover src={r.coverUrl} title={r.title} w={96} h={144} />
                  <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.title}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {heading && <div className="muted" style={{ fontSize: 13, fontWeight: 700 }}>{heading}</div>}
      {error && <div className="err">{error}</div>}
      {results && !loading && results.length === 0 && <div className="empty row" style={{ gap: 14 }}><Maskot pose="bingung" h={88} /><span>Tidak ketemu. Coba kata kunci lain, atau <Link to="/unggah">unggah file milikmu</Link>.</span></div>}

      <div className="results">
        {list.map((r) => {
          const libId = added[r.source + r.sourceId] ?? r.inLibrary
          const meta = [r.totalPages ? `${r.totalPages} hal` : '', LANG[r.language] ?? '', r.publishedYear ? String(r.publishedYear) : ''].filter(Boolean)
          return (
            <div key={r.source + r.sourceId} style={{ display: 'flex', gap: 12, background: '#fff', borderRadius: 16, padding: 12, boxShadow: '0 1px 2px rgba(0,0,0,.06)' }}>
              <Cover src={r.coverUrl} title={r.title} w={64} h={96} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3 }}>{r.title}</div>
                <div className="muted" style={{ fontSize: 13 }}>{firstAuthor(r.authors)}</div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                  {meta.map((m) => <span key={m} style={{ fontSize: 11, fontWeight: 600, padding: '3px 7px', borderRadius: 6, background: 'var(--soft)' }}>{m}</span>)}
                  {r.freeToRead && <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 7px', borderRadius: 6, background: 'var(--acc-tint)', color: 'var(--acc)' }}>Baca penuh di sini</span>}
                  {freeMode && r.categories && <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 7px', borderRadius: 6, background: 'var(--soft)' }}>{r.categories}</span>}
                </div>
                <div className="row" style={{ marginTop: 'auto', gap: 6, paddingTop: 6 }}>
                  {libId ? (
                    r.freeToRead
                      ? <Link to={`/baca/${libId}`} className="btn" style={{ flex: 1, height: 36, borderRadius: 10, fontSize: 13 }}>Lanjut baca</Link>
                      : <Link to={`/buku/${libId}`} className="btn soft" style={{ flex: 1, height: 36, borderRadius: 10, fontSize: 13 }}>Sudah di rakmu</Link>
                  ) : (
                    <>
                      <button className="btn ghost" style={{ flex: 1, height: 36, borderRadius: 10, fontSize: 13 }} onClick={() => add(r, 'wishlist')}>+ Wishlist</button>
                      {r.freeToRead
                        ? <button className="btn" style={{ flex: 1, height: 36, borderRadius: 10, fontSize: 13 }} onClick={() => add(r, 'reading', true)}>Baca sekarang</button>
                        : <button className="btn tint" style={{ flex: 1, height: 36, borderRadius: 10, fontSize: 13 }} onClick={() => add(r, 'reading')}>Mulai baca</button>}
                    </>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
