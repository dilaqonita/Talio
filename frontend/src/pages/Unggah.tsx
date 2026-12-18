import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { api, type Book, type Upload, type UploadResult } from '../api'
import { Back, Cover, Maskot, Sheet, Spinner, useToast } from '../components/ui'

GlobalWorkerOptions.workerSrc = pdfWorker

const LABELS = ['Membaca isi file', 'Menemukan ISBN di halaman hak cipta', 'Mengambil data dan sampul dari Open Library', 'AI melengkapi genre dan bahasa']
const MAX = 100 * 1024 * 1024

function mb(n: number) {
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} mb`
}

// Kirim file dengan XHR supaya kemajuan unggahnya kelihatan.
function send(file: File, onProgress: (f: number) => void, xhrRef: { current: XMLHttpRequest | null }) {
  return new Promise<UploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhrRef.current = xhr
    xhr.open('POST', '/api/uploads')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => {
      let data: unknown = null
      try { data = JSON.parse(xhr.responseText) } catch { /* bukan JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as UploadResult)
      else reject(new Error((data as { error?: string })?.error || 'Unggahan gagal.'))
    }
    xhr.onerror = () => reject(new Error('Tidak bisa terhubung ke server.'))
    xhr.onabort = () => reject(new Error('dibatalkan'))
    const fd = new FormData()
    fd.append('file', file)
    xhr.send(fd)
  })
}

// Sampul cadangan untuk PDF: gambar halaman pertamanya.
async function pdfCover(file: File): Promise<Blob | null> {
  try {
    const task = getDocument({ data: await file.arrayBuffer() })
    const doc = await task.promise
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: 600 / base.width })
    const c = document.createElement('canvas')
    c.width = Math.floor(vp.width)
    c.height = Math.floor(vp.height)
    await page.render({ canvas: c, viewport: vp }).promise
    void task.destroy()
    return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85))
  } catch {
    return null
  }
}

type Stage = { t: 'idle' } | { t: 'scan'; file: File; step: number; sent: number } | { t: 'review'; r: UploadResult }

export default function Unggah() {
  const [list, setList] = useState<Upload[] | null>(null)
  const [stage, setStage] = useState<Stage>({ t: 'idle' })
  const [drag, setDrag] = useState(false)
  const [ask, setAsk] = useState<Upload | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const xhr = useRef<XMLHttpRequest | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const toast = useToast()
  const nav = useNavigate()

  const load = () => api.get<Upload[]>('/api/uploads').then(setList).catch((e) => toast(e.message))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [])
  useEffect(() => () => window.clearInterval(timer.current), [])

  async function start(file: File) {
    const ext = file.name.toLowerCase().split('.').pop()
    if (ext !== 'pdf' && ext !== 'epub') return toast('Pilih file EPUB atau PDF.')
    if (file.size > MAX) return toast('File lebih dari 100 mb.')
    setStage({ t: 'scan', file, step: 0, sent: 0 })
    try {
      const r = await send(file, (f) => {
        setStage((s) => (s.t === 'scan' ? { ...s, sent: f } : s))
        // Setelah file terkirim, server membaca isinya; langkah berikutnya maju pelan-pelan.
        if (f >= 1 && timer.current === undefined) {
          timer.current = window.setInterval(() => setStage((s) => (s.t === 'scan' && s.step < 3 ? { ...s, step: s.step + 1 } : s)), 1400)
        }
      }, xhr)
      window.clearInterval(timer.current)
      timer.current = undefined
      if (r.needsCover && r.format === 'pdf') {
        const blob = await pdfCover(file)
        if (blob) {
          await api.post(`/api/uploads/${r.uploadId}/cover`, blob).catch(() => {})
          r.book = await api.get<{ book: Book }>(`/api/books/${r.book.id}`).then((d) => d.book).catch(() => r.book)
        }
      }
      setStage({ t: 'review', r })
      load()
    } catch (e) {
      window.clearInterval(timer.current)
      timer.current = undefined
      setStage({ t: 'idle' })
      if ((e as Error).message !== 'dibatalkan') toast((e as Error).message)
    }
  }

  function pickFiles(files: FileList | null) {
    if (files?.[0]) void start(files[0])
    if (input.current) input.current.value = ''
  }

  return (
    <div className="page no-nav narrow" style={{ paddingTop: 18 }}>
      <Back label="Kembali" />
      <div style={{ marginTop: -6 }}>
        <h1 className="h1">bukumu</h1>
        <div className="mono" style={{ marginTop: 8 }}>hanya bisa dibuka olehmu</div>
      </div>

      <input ref={input} type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" hidden onChange={(e) => pickFiles(e.target.files)} />

      {stage.t === 'idle' && (
        <button onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pickFiles(e.dataTransfer.files) }}
          style={{ border: '2px dashed var(--acc-2)', background: drag ? 'var(--acc-tint)' : 'var(--card)', borderRadius: 22, padding: '24px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--acc-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--acc)' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>
          </span>
          <span className="num" style={{ fontSize: 19 }}>pilih file</span>
          <span className="muted" style={{ fontSize: 13, textAlign: 'center', lineHeight: 1.45 }}>Judul, penulis, penerbit, dan sampul<br />terisi sendiri</span>
          <span className="mono" style={{ fontSize: 11 }}>epub atau pdf, maks 100 mb</span>
        </button>
      )}

      {stage.t === 'scan' && (
        <div className="card stack" style={{ gap: 12, padding: 18 }}>
          <div className="row" style={{ gap: 12 }}>
            <div className="mono" style={{ width: 46, height: 64, borderRadius: 4, background: '#EFE7DD', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, flex: 'none' }}>
              {stage.file.name.split('.').pop()?.toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stage.file.name}</div>
              <div className="mono" style={{ fontSize: 11, marginTop: 4 }}>
                {stage.sent < 1 ? `mengunggah ${Math.round(stage.sent * 100)}% dari ${mb(stage.file.size)}` : mb(stage.file.size)}
              </div>
            </div>
          </div>
          {LABELS.map((label, i) => {
            const step = stage.sent < 1 ? -1 : stage.step
            const done = i < step
            return (
              <div key={label} className="row" style={{ gap: 10, fontSize: 14 }}>
                <span style={{
                  flex: 'none', width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  ...(done ? { background: 'var(--acc)' } : { border: `2px solid ${i === step ? 'var(--acc)' : 'var(--line)'}` }),
                }}>
                  {done && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                </span>
                <span style={i <= step ? { fontWeight: 700 } : { color: '#A89D92' }}>{label}</span>
              </div>
            )
          })}
          <button className="link-btn" style={{ alignSelf: 'flex-start', padding: 0, fontSize: 13, minHeight: 40 }} onClick={() => xhr.current?.abort()}>Batalkan</button>
        </div>
      )}

      {stage.t === 'review' && (
        <Review r={stage.r} onDone={() => { setStage({ t: 'idle' }); load() }} onRead={(id) => nav(`/baca/${id}`)} />
      )}

      <div className="mono" style={{ fontSize: 12, color: 'var(--ink)' }}>
        sudah diunggah<span className="muted" style={{ marginLeft: 8 }}>{list?.length ?? ''}</span>
      </div>

      {!list ? <Spinner /> : (
        <div className="stack">
          {list.map((u) => (
            <div key={u.id} className="card tight row" style={{ gap: 12, padding: 12 }}>
              <button onClick={() => nav(`/buku/${u.bookId}`)} aria-label={`Detail ${u.title}`} style={{ border: 0, background: 'none', padding: 0, lineHeight: 0 }}>
                <Cover src={u.coverUrl} title={u.title} w={46} h={68} />
              </button>
              <div className="stack" style={{ flex: 1, gap: 4 }}>
                <div style={{ fontWeight: 800, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.title}</div>
                <div className="mono" style={{ fontSize: 11 }}>{u.format.toUpperCase()}, {u.pages ? `${u.pages} halaman` : mb(u.size)}</div>
                <div className="bar" style={{ height: 5 }}><i style={{ width: `${u.pages ? Math.min(100, (u.current / u.pages) * 100) : 0}%` }} /></div>
              </div>
              <button aria-label={`Hapus ${u.title}`} onClick={() => setAsk(u)} style={{ flex: 'none', width: 38, height: 38, borderRadius: '50%', border: '1px solid var(--line)', background: '#fff', color: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
              </button>
              <button onClick={() => nav(`/baca/${u.bookId}`)} style={{ flex: 'none', height: 38, padding: '0 14px', borderRadius: 999, border: 0, background: 'var(--acc)', color: '#fff', fontWeight: 800, fontSize: 13 }}>baca</button>
            </div>
          ))}
          {list.length === 0 && <div className="empty row" style={{ gap: 14 }}><Maskot pose="tumpuk" h={84} /><span>Belum ada file. Buku yang kamu unggah hanya bisa dibuka olehmu.</span></div>}
        </div>
      )}

      {ask && (
        <Sheet title={`Hapus ${ask.title}?`} onClose={() => setAsk(null)}>
          <div style={{ fontSize: 15, lineHeight: 1.5 }}>File dan penanda halamannya dihapus dari server. Bukunya tetap ada di rakmu.</div>
          <div className="row">
            <button className="btn ghost" style={{ flex: 1 }} onClick={() => setAsk(null)}>Batal</button>
            <button className="btn" style={{ flex: 1 }} onClick={async () => {
              try {
                await api.del(`/api/uploads/${ask.id}`)
                setList((l) => l?.filter((x) => x.id !== ask.id) ?? null)
                toast(`File ${ask.title} dihapus.`)
              } catch (e) { toast((e as Error).message) }
              setAsk(null)
            }}>Hapus</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

// ---------- Kartu hasil: data yang terisi otomatis, bisa diubah ----------

const FIELDS: { k: keyof Book; label: string; num?: boolean }[] = [
  { k: 'title', label: 'Judul' },
  { k: 'authors', label: 'Penulis' },
  { k: 'publisher', label: 'Penerbit' },
  { k: 'publishedYear', label: 'Tahun', num: true },
  { k: 'totalPages', label: 'Halaman', num: true },
  { k: 'language', label: 'Bahasa' },
  { k: 'categories', label: 'Genre' },
]

function Review({ r, onDone, onRead }: { r: UploadResult; onDone: () => void; onRead: (bookId: number) => void }) {
  const [book, setBook] = useState(r.book)
  const [edit, setEdit] = useState(false)
  const [form, setForm] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map((f) => [f.k, book[f.k] ? String(book[f.k]) : ''])))
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  async function persist(status?: 'reading') {
    setBusy(true)
    const body: Record<string, unknown> = {}
    for (const f of FIELDS) body[f.k] = f.num ? Number(form[f.k]) || 0 : form[f.k].trim()
    if (!String(body.title)) body.title = book.title
    if (status) body.status = status
    try {
      const nb = await api.patch<Book>(`/api/books/${book.id}`, body)
      setBook(nb)
      return true
    } catch (e) {
      toast((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const facts = FIELDS.slice(2).filter((f) => book[f.k])
  const missing = !r.steps.openLibrary && !r.steps.ai

  return (
    <div className="card stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 14, alignItems: 'flex-end' }}>
        <Cover src={book.coverUrl} title={book.title} w={92} h={136} />
        <div style={{ paddingBottom: 4 }}>
          <div className="num" style={{ fontSize: 24, lineHeight: 1.1 }}>{book.title}</div>
          <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>{book.authors || 'Penulis belum diketahui'}</div>
        </div>
      </div>

      {!edit ? (
        <>
          {facts.length > 0 && (
            <div className="grid2" style={{ gap: 8 }}>
              {facts.map((f) => (
                <div key={f.k} style={{ background: 'var(--bg)', borderRadius: 12, padding: '9px 11px' }}>
                  <div className="acc" style={{ fontSize: 11, fontWeight: 700 }}>{f.label}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>{String(book[f.k])}</div>
                </div>
              ))}
            </div>
          )}
          {missing && <div className="muted" style={{ fontSize: 13 }}>Datanya tidak ketemu di Open Library, jadi diisi dari file saja.</div>}
          <button className="link-btn" style={{ alignSelf: 'flex-start', padding: 0, fontSize: 13, minHeight: 40 }} onClick={() => setEdit(true)}>Ada yang salah? Ubah</button>
        </>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {FIELDS.map((f) => (
            <div key={f.k} className="field" style={{ gap: 4 }}>
              <label htmlFor={`f-${f.k}`} style={{ fontSize: 12 }}>{f.label}</label>
              <input id={`f-${f.k}`} className="input" style={{ height: 44, background: 'var(--bg)' }} inputMode={f.num ? 'numeric' : undefined}
                value={form[f.k]} onChange={(e) => setForm({ ...form, [f.k]: f.num ? e.target.value.replace(/\D/g, '') : e.target.value })} />
            </div>
          ))}
          <button className="btn ghost" style={{ height: 44 }} disabled={busy} onClick={async () => { if (await persist()) setEdit(false) }}>Selesai mengubah</button>
        </div>
      )}

      <div className="row">
        <button className="btn ghost" style={{ flex: 1 }} disabled={busy} onClick={async () => {
          if (!edit || (await persist())) { toast(`${book.title} masuk wishlist.`); onDone() }
        }}>Simpan</button>
        <button className="btn" style={{ flex: 2 }} disabled={busy} onClick={async () => {
          if (await persist('reading')) onRead(book.id)
        }}>Mulai baca</button>
      </div>
    </div>
  )
}
