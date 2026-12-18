import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type Me } from '../api'
import { useAuth } from '../auth'
import { Maskot, Wordmark } from '../components/ui'

const SPINES: [number, number, string, string?][] = [
  [26, 105, '#F6D58E'], [34, 133, '#E8E4D8'], [22, 91, '#F07A3A'], [30, 122, '#F5F0E8'],
  [38, 143, '#A64B5C'], [24, 112, '#E8E4D8', 'tilt'], [28, 98, '#F2C14E', 'gap'], [32, 130, '#F6D58E'],
]

export default function Masuk() {
  const [daftar, setDaftar] = useState(true)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { setMe } = useAuth()
  const nav = useNavigate()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const me = await api.post<Me>(daftar ? '/api/auth/register' : '/api/auth/login', { name, email, password })
      setMe(me)
      nav(me.needsGoal ? '/target' : '/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const tab = (on: boolean) => ({
    flex: 1, border: 0, borderRadius: 10, padding: 10, fontSize: 14, fontWeight: 700, minHeight: 44,
    background: on ? '#fff' : 'transparent', color: on ? 'var(--ink)' : 'var(--muted)',
    boxShadow: on ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
  })

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ position: 'relative', height: 236, background: 'var(--acc)', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: 24, left: 24 }}>
          <Wordmark size={30} ink="#F5F0E8" page="#E9B7A3" />
          <div className="mono" style={{ color: '#EAD3CF', marginTop: 8 }}>home for every story</div>
        </div>
        <div aria-hidden="true" style={{ position: 'absolute', left: 24, bottom: 0, display: 'flex', alignItems: 'flex-end', gap: 4 }}>
          {SPINES.slice(0, 5).map(([w, h, c, mod], i) => (
            <div key={i} style={{
              width: w * 0.8, height: h * 0.7, background: c, borderRadius: '3px 3px 0 0',
              transform: mod === 'tilt' ? 'rotate(8deg)' : undefined, transformOrigin: 'bottom left',
            }} />
          ))}
        </div>
        <Maskot pose="baca" h={196} style={{ position: 'absolute', right: 6, bottom: -2 }} />
      </div>

      <form onSubmit={submit} style={{ padding: '28px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <h1 className="h1" style={{ fontSize: 32, lineHeight: 1.12 }}>Rak bukumu,<br />versimu sendiri.</h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>Catat yang ingin kamu baca, yang sedang dibaca, dan yang sudah selesai.</p>
        </div>

        <div role="tablist" aria-label="Masuk atau daftar" style={{ display: 'flex', gap: 6, background: 'var(--soft)', padding: 4, borderRadius: 14 }}>
          <button type="button" role="tab" aria-selected={!daftar} style={tab(!daftar)} onClick={() => { setDaftar(false); setError('') }}>Masuk</button>
          <button type="button" role="tab" aria-selected={daftar} style={tab(daftar)} onClick={() => { setDaftar(true); setError('') }}>Daftar</button>
        </div>

        {daftar && (
          <div className="field">
            <label htmlFor="nama">Nama panggilan</label>
            <input id="nama" className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Misalnya: Ainun" autoComplete="nickname" />
          </div>
        )}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="kamu@email.com" autoComplete="email" />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 6 karakter" autoComplete={daftar ? 'new-password' : 'current-password'} />
        </div>

        {error && <div className="err" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Sebentar…' : daftar ? 'Buat akun' : 'Masuk'}</button>
        <p className="muted" style={{ margin: 0, textAlign: 'center', fontSize: 13 }}>
          {daftar ? 'Setelah daftar, kamu langsung diminta mengisi target tahunan.' : 'Selamat datang kembali. Rakmu menunggu.'}
        </p>
      </form>
    </div>
  )
}
