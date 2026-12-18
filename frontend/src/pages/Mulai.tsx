import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { Maskot, Wordmark } from '../components/ui'

const SPINES: [number, number, string][] = [
  [21, 74, '#F6D58E'], [27, 93, '#E8E4D8'], [18, 64, '#F07A3A'], [24, 85, '#F5F0E8'], [30, 100, '#A64B5C'],
]

// Layar pertama: tanpa daftar akun. "Mulai" membuat rak baru untuk browser ini.
export default function Mulai() {
  const { start } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nav = useNavigate()

  async function go() {
    setBusy(true)
    setError('')
    try {
      const me = await start()
      nav(me.needsGoal ? '/target' : '/', { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="welcome">
      <div className="welcome-art">
        <div className="welcome-brand">
          <Wordmark size={30} ink="#F5F0E8" page="#E9B7A3" />
          <div className="mono" style={{ color: '#EAD3CF', marginTop: 8 }}>home for every story</div>
        </div>
        <div aria-hidden="true" className="welcome-spines">
          {SPINES.map(([w, h, c], i) => <div key={i} style={{ width: w, height: h, background: c }} />)}
        </div>
        <Maskot pose="baca" h={196} style={{ position: 'absolute', right: 6, bottom: -2 }} />
      </div>

      <div className="welcome-body">
        <div>
          <h1 className="h1 welcome-title">Rak bukumu,<br />versimu sendiri.</h1>
          <p className="muted" style={{ margin: '10px 0 0' }}>Catat yang ingin kamu baca, yang sedang dibaca, dan yang sudah selesai.</p>
        </div>
        {error && <div className="err" role="alert">{error}</div>}
        <button className="btn welcome-btn" disabled={busy} onClick={go}>{busy ? 'Sebentar…' : 'Mulai'}</button>
        <p className="mono" style={{ margin: 0 }}>Tanpa akun. Rakmu tersimpan di browser ini.</p>
      </div>
    </div>
  )
}
