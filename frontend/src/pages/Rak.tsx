import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Book, type Shelf, type ShelfItem } from '../api'
import { colorFor, DecorSvg, Maskot, Sheet, Spinner, useToast } from '../components/ui'

type Decor = 'mush' | 'vase' | 'candle'
const DECOR_NAME: Record<Decor, string> = { mush: 'jamur', vase: 'bunga', candle: 'lilin' }

type SheetState =
  | { t: 'addDecor'; shelf: Shelf }
  | { t: 'editDecor'; shelf: Shelf; item: ShelfItem; index: number }
  | { t: 'newShelf' }
  | { t: 'editShelf'; shelf: Shelf }
  | { t: 'confirmShelf'; shelf: Shelf }
  | { t: 'addBook'; shelf: Shelf }
  | null

function lightText(bg: string) {
  return bg === '#E9B949' ? '#2A1E17' : '#FFFCF8'
}

export default function Rak() {
  const [shelves, setShelves] = useState<Shelf[] | null>(null)
  const [total, setTotal] = useState(0)
  const [covers, setCovers] = useState(false)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [draft, setDraft] = useState('')
  const [allBooks, setAllBooks] = useState<Book[]>([])
  const [error, setError] = useState('')
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ shelves: Shelf[]; totalBooks: number }>('/api/shelves')
      setShelves(r.shelves)
      setTotal(r.totalBooks)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => { load() }, [load])

  // Ganti satu rak dengan versi terbaru dari server.
  const put = (s: Shelf) => setShelves((list) => list?.map((x) => (x.id === s.id ? s : x)) ?? null)
  const fail = (e: unknown) => toast((e as Error).message)
  const close = () => setSheet(null)

  async function addDecor(kind: Decor) {
    if (sheet?.t !== 'addDecor') return
    try {
      put(await api.post<Shelf>(`/api/shelves/${sheet.shelf.id}/items`, { kind }))
      close()
    } catch (e) { fail(e) }
  }

  async function changeDecor(kind: Decor) {
    if (sheet?.t !== 'editDecor') return
    try {
      const s = await api.patch<Shelf>(`/api/shelf-items/${sheet.item.id}`, { kind })
      put(s)
      setSheet({ ...sheet, shelf: s, item: { ...sheet.item, kind } })
    } catch (e) { fail(e) }
  }

  async function moveDecor(dir: -1 | 1) {
    if (sheet?.t !== 'editDecor') return
    const to = sheet.index + dir
    if (to < 0 || to >= sheet.shelf.items.length) return
    try {
      const s = await api.patch<Shelf>(`/api/shelf-items/${sheet.item.id}`, { index: to })
      put(s)
      setSheet({ ...sheet, shelf: s, index: to })
    } catch (e) { fail(e) }
  }

  async function deleteDecor() {
    if (sheet?.t !== 'editDecor') return
    const { shelf, item, index } = sheet
    try {
      put(await api.del<Shelf>(`/api/shelf-items/${item.id}`))
      close()
      toast({
        text: `${DECOR_NAME[item.kind as Decor]} dihapus`,
        undo: async () => {
          // Kembalikan: tambah lagi lalu geser ke posisi semula.
          const s = await api.post<Shelf>(`/api/shelves/${shelf.id}/items`, { kind: item.kind })
          const again = s.items.find((x) => x.kind === item.kind && x.id > 0 && !shelf.items.some((y) => y.id === x.id))
          put(again ? await api.patch<Shelf>(`/api/shelf-items/${again.id}`, { index }) : s)
        },
      })
    } catch (e) { fail(e) }
  }

  async function saveName() {
    const name = draft.trim().toLowerCase()
    if (!name) return
    try {
      if (sheet?.t === 'newShelf') {
        const s = await api.post<Shelf>('/api/shelves', { name })
        setShelves((list) => [...(list ?? []), s])
        toast(`rak ${s.name} dibuat`)
      } else if (sheet?.t === 'editShelf') {
        await api.patch(`/api/shelves/${sheet.shelf.id}`, { name })
        put({ ...sheet.shelf, name })
      }
      close()
    } catch (e) { fail(e) }
  }

  async function deleteShelf() {
    if (sheet?.t !== 'confirmShelf') return
    try {
      await api.del(`/api/shelves/${sheet.shelf.id}`)
      setShelves((list) => list?.filter((x) => x.id !== sheet.shelf.id) ?? null)
      toast(`rak ${sheet.shelf.name} dihapus`)
      close()
    } catch (e) { fail(e) }
  }

  async function openAddBook(shelf: Shelf) {
    setSheet({ t: 'addBook', shelf })
    try { setAllBooks(await api.get<Book[]>('/api/books')) } catch (e) { fail(e) }
  }

  async function addBook(bookId: number) {
    if (sheet?.t !== 'addBook') return
    try {
      const s = await api.post<Shelf>(`/api/shelves/${sheet.shelf.id}/items`, { kind: 'book', bookId })
      put(s)
      setSheet({ ...sheet, shelf: s })
    } catch (e) { fail(e) }
  }

  if (error) return <div className="page"><div className="err">{error}</div></div>
  if (!shelves) return <Spinner />

  const decorCount = (s: Shelf) => s.items.filter((i) => i.kind !== 'book').length
  const tile = (active: boolean) => ({
    height: 110, borderRadius: 16, fontSize: 13, fontWeight: 700, display: 'flex', flexDirection: 'column' as const,
    alignItems: 'center', justifyContent: 'flex-end', gap: 8, paddingBottom: 12,
    background: active ? 'var(--acc-tint)' : 'var(--bg)', border: active ? '2px solid var(--acc)' : '1px solid var(--line)',
  })

  return (
    <div className="page" style={{ gap: 18 }}>
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <div>
          <h1 className="h1" style={{ fontSize: 40 }}>rakku</h1>
          <div className="mono" style={{ marginTop: 8 }}>{total} buku di rakmu</div>
        </div>
        <Maskot pose="kucing" h={70} />
      </div>

      <div className="between">
        <div role="group" aria-label="Tampilan rak" className="row" style={{ gap: 6 }}>
          <button className={`seg ${covers ? '' : 'on'}`} onClick={() => setCovers(false)}>punggung</button>
          <button className={`seg ${covers ? 'on' : ''}`} onClick={() => setCovers(true)}>sampul</button>
        </div>
        <button className="link-btn mono" onClick={() => { setDraft(''); setSheet({ t: 'newShelf' }) }}>+ rak baru</button>
      </div>

      {shelves.map((sh) => (
        <section key={sh.id} className="stack" style={{ gap: 8 }}>
          <div className="between">
            {sh.kind === 'custom' ? (
              <button onClick={() => { setDraft(sh.name); setSheet({ t: 'editShelf', shelf: sh }) }} aria-label={`Ubah rak ${sh.name}`}
                style={{ border: 0, background: 'none', padding: 0, minHeight: 36, display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 800 }}>
                {sh.name}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#7A2638" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
                <span className="mono">{sh.books} buku</span>
              </button>
            ) : (
              <span style={{ fontSize: 15, fontWeight: 800 }}>{sh.name}<span className="mono" style={{ marginLeft: 8 }}>{sh.books} buku</span></span>
            )}
            <div className="row" style={{ gap: 4 }}>
              {sh.kind === 'custom' && <button className="link-btn mono" style={{ minHeight: 36 }} onClick={() => openAddBook(sh)}>+ buku</button>}
              <button className="link-btn mono" style={{ minHeight: 36 }} onClick={() => setSheet({ t: 'addDecor', shelf: sh })}>+ hiasan</button>
            </div>
          </div>
          <div className="shelf-box">
            {sh.items.length === 0 ? (
              <div style={{ height: 140, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <span className="muted" style={{ fontSize: 14, fontWeight: 700 }}>rak ini masih kosong</span>
                {sh.kind === 'custom'
                  ? <button className="link-btn" onClick={() => openAddBook(sh)}>pilih buku</button>
                  : <Link to="/cari" style={{ fontWeight: 800, padding: '8px 12px' }}>cari buku</Link>}
              </div>
            ) : (
              <div className="shelf-row">
                {sh.items.map((it, i) => {
                  if (it.kind !== 'book') {
                    const sel = sheet?.t === 'editDecor' && sheet.item.id === it.id
                    return (
                      <button key={`d${it.id}`} className={`decor ${sel ? 'sel' : ''}`} aria-label={`Ubah hiasan ${DECOR_NAME[it.kind]}`}
                        onClick={() => setSheet({ t: 'editDecor', shelf: sh, item: it, index: i })}>
                        <DecorSvg kind={it.kind} />
                      </button>
                    )
                  }
                  const b = it.book!
                  const firstBook = sh.items.findIndex((x) => x.kind === 'book') === i && sh.kind !== 'custom'
                  if ((covers || firstBook) && b.coverUrl) {
                    return (
                      <Link key={`b${b.id}`} to={`/buku/${b.id}`} className="face" aria-label={b.title}>
                        <img src={b.coverUrl} alt={`Sampul ${b.title}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} loading="lazy" />
                      </Link>
                    )
                  }
                  const bg = colorFor(b.title)
                  return (
                    <Link key={`b${b.id}`} to={`/buku/${b.id}`} className="spine" aria-label={b.title}
                      style={{ width: Math.round(16 + Math.min(b.totalPages || 250, 800) / 28), height: 110 + ((i * 17) % 28), background: bg }}>
                      <span style={{ color: lightText(bg) }}>{b.title}</span>
                    </Link>
                  )
                })}
              </div>
            )}
            <div className="shelf-plank" />
          </div>
        </section>
      ))}

      {sheet?.t === 'addDecor' && (
        <Sheet title={`hiasan untuk ${sheet.shelf.name}`} onClose={close}>
          {decorCount(sheet.shelf) >= 3 ? (
            <div className="err" style={{ lineHeight: 1.5 }}>Rak ini sudah punya 3 hiasan.<br />Ketuk salah satu hiasan di rak untuk mengganti atau menghapusnya.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              {(['mush', 'vase', 'candle'] as Decor[]).map((k) => (
                <button key={k} style={tile(false)} onClick={() => addDecor(k)}><DecorSvg kind={k} />{DECOR_NAME[k]}</button>
              ))}
            </div>
          )}
        </Sheet>
      )}

      {sheet?.t === 'editDecor' && (
        <Sheet title={`ubah ${DECOR_NAME[sheet.item.kind as Decor]}`} onClose={close}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {(['mush', 'vase', 'candle'] as Decor[]).map((k) => (
              <button key={k} style={tile(sheet.item.kind === k)} onClick={() => changeDecor(k)}><DecorSvg kind={k} />{DECOR_NAME[k]}</button>
            ))}
          </div>
          <div className="grid2">
            <button className="btn soft" disabled={sheet.index === 0} onClick={() => moveDecor(-1)}>← geser</button>
            <button className="btn soft" disabled={sheet.index >= sheet.shelf.items.length - 1} onClick={() => moveDecor(1)}>geser →</button>
          </div>
          <button className="btn danger-outline" onClick={deleteDecor}>hapus hiasan</button>
        </Sheet>
      )}

      {(sheet?.t === 'newShelf' || sheet?.t === 'editShelf') && (
        <Sheet title={sheet.t === 'newShelf' ? 'rak baru' : 'ubah rak'} onClose={close}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); saveName() }}>
            <div className="field">
              <label htmlFor="nama-rak">nama rak</label>
              <input id="nama-rak" className="input" autoFocus maxLength={30} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="misal: buku kuliah" style={{ background: 'var(--bg)', fontWeight: 700 }} />
            </div>
            <button className="btn" disabled={!draft.trim()}>{sheet.t === 'newShelf' ? 'buat rak' : 'simpan'}</button>
          </form>
          {sheet.t === 'editShelf' && (
            <button className="link-btn" style={{ height: 48 }} onClick={() => setSheet({ t: 'confirmShelf', shelf: sheet.shelf })}>hapus rak</button>
          )}
        </Sheet>
      )}

      {sheet?.t === 'confirmShelf' && (
        <Sheet title={`hapus ${sheet.shelf.name}?`} onClose={close}>
          <div style={{ fontSize: 15 }}>
            {sheet.shelf.books ? `${sheet.shelf.books} buku di rak ini tetap ada di koleksimu, hanya raknya yang hilang.` : 'Rak ini kosong.'}
          </div>
          <div className="row">
            <button className="btn ghost" style={{ flex: 1 }} onClick={close}>batal</button>
            <button className="btn" style={{ flex: 1 }} onClick={deleteShelf}>hapus</button>
          </div>
        </Sheet>
      )}

      {sheet?.t === 'addBook' && (
        <Sheet title={`isi ${sheet.shelf.name}`} onClose={close}>
          {allBooks.length === 0 && <div className="empty">Belum ada buku. <Link to="/cari">Cari buku</Link></div>}
          <div className="stack" style={{ gap: 6 }}>
            {allBooks.map((b) => {
              const item = sheet.shelf.items.find((x) => x.book?.id === b.id)
              return (
                <div key={b.id} className="between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{b.title}</span>
                  {item ? (
                    <button className="link-btn" style={{ color: 'var(--muted)' }} onClick={async () => {
                      try {
                        const s = await api.del<Shelf>(`/api/shelf-items/${item.id}`)
                        put(s)
                        setSheet({ ...sheet, shelf: s })
                      } catch (e) { fail(e) }
                    }}>keluarkan</button>
                  ) : (
                    <button className="link-btn" onClick={() => addBook(b.id)}>+ masukkan</button>
                  )}
                </div>
              )
            })}
          </div>
        </Sheet>
      )}
    </div>
  )
}
