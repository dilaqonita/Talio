import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, type BookDetail } from '../api'
import { Cover, Spinner, useToast } from '../components/ui'

// ---------- Suara suasana, dibuat langsung dengan Web Audio (tanpa file audio) ----------

type Sound = 'hujan' | 'kafe' | 'perpus' | 'hening'

class Ambient {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private nodes: AudioNode[] = []
  private timers: number[] = []

  private noise(kind: 'white' | 'brown', seconds = 4) {
    const ctx = this.ctx!
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
    const data = buf.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'white') data[i] = w
      else {
        last = (last + 0.02 * w) / 1.02
        data[i] = last * 3.5
      }
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.start()
    this.nodes.push(src)
    return src
  }

  private chain(src: AudioNode, ...rest: AudioNode[]) {
    let cur = src
    for (const n of rest) {
      cur.connect(n)
      this.nodes.push(n)
      cur = n
    }
    cur.connect(this.master!)
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7) {
    const f = this.ctx!.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    return f
  }

  private gain(v: number) {
    const g = this.ctx!.createGain()
    g.gain.value = v
    return g
  }

  // Bunyi pendek berulang secara acak (tetesan, denting cangkir, halaman dibalik).
  private every(minMs: number, maxMs: number, fn: () => void) {
    const tick = () => {
      fn()
      this.timers.push(window.setTimeout(tick, minMs + Math.random() * (maxMs - minMs)))
    }
    this.timers.push(window.setTimeout(tick, minMs + Math.random() * (maxMs - minMs)))
  }

  private ping(freq: number, vol: number, decay: number) {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + decay)
    o.connect(g).connect(this.master!)
    o.start()
    o.stop(ctx.currentTime + decay + 0.05)
  }

  private burst(freq: number, vol: number, dur: number) {
    const ctx = this.ctx!
    const len = Math.floor(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.value = vol
    src.connect(f).connect(g).connect(this.master!)
    src.start()
  }

  play(kind: Sound) {
    this.stop()
    if (kind === 'hening') return
    if (!this.ctx) this.ctx = new AudioContext()
    void this.ctx.resume()
    this.master = this.ctx.createGain()
    this.master.gain.value = 0
    this.master.gain.linearRampToValueAtTime(0.9, this.ctx.currentTime + 1.2)
    this.master.connect(this.ctx.destination)

    if (kind === 'hujan') {
      this.chain(this.noise('brown'), this.filter('lowpass', 900), this.gain(0.55))
      this.chain(this.noise('white'), this.filter('highpass', 2500), this.filter('lowpass', 7000), this.gain(0.05))
      this.every(40, 160, () => this.burst(2500 + Math.random() * 3000, 0.05 + Math.random() * 0.06, 0.02))
    } else if (kind === 'kafe') {
      this.chain(this.noise('brown'), this.filter('lowpass', 450), this.gain(0.45))
      const murmur = this.gain(0.06)
      const lfo = this.ctx.createOscillator()
      const depth = this.gain(0.04)
      lfo.frequency.value = 0.3
      lfo.connect(depth).connect(murmur.gain)
      lfo.start()
      this.nodes.push(lfo, depth)
      this.chain(this.noise('white'), this.filter('bandpass', 550, 1.2), murmur)
      this.every(2500, 7000, () => this.ping(2200 + Math.random() * 1400, 0.035, 0.5))
    } else if (kind === 'perpus') {
      this.chain(this.noise('brown'), this.filter('lowpass', 220), this.gain(0.35))
      this.every(1000, 1001, () => this.burst(3500, 0.04, 0.008))
      this.every(9000, 22000, () => this.burst(1800, 0.12, 0.35))
    }
  }

  stop() {
    this.timers.forEach((t) => window.clearTimeout(t))
    this.timers = []
    for (const n of this.nodes) {
      try {
        if (n instanceof AudioScheduledSourceNode) n.stop()
        n.disconnect()
      } catch { /* sudah berhenti */ }
    }
    this.nodes = []
    this.master?.disconnect()
    this.master = null
  }

  chime() {
    if (!this.ctx) this.ctx = new AudioContext()
    if (!this.master) {
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
    }
    this.ping(880, 0.15, 1.6)
    window.setTimeout(() => this.ping(1320, 0.12, 1.8), 220)
  }

  close() {
    this.stop()
    void this.ctx?.close()
    this.ctx = null
  }
}

const SOUNDS: { id: Sound; label: string; icon: string }[] = [
  { id: 'hujan', label: 'Hujan', icon: 'M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9 3.5 3.5 0 0 1 17 16M9 18l-1 3M13 18l-1 3M17 18l-1 3' },
  { id: 'kafe', label: 'Kafe', icon: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v3M12 3v3' },
  { id: 'perpus', label: 'Perpus', icon: 'M4 19V5h4v14M8 19V5h4v14M14 6l3.5-1 3.5 13.5-3.5 1zM3 21h18' },
  { id: 'hening', label: 'Hening', icon: 'M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6' },
]
const TARGETS = [15, 30, 45, 60]

function clock(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`
}

export default function Fokus() {
  const { id } = useParams()
  const [d, setD] = useState<BookDetail | null>(null)
  const [sound, setSound] = useState<Sound>(() => (localStorage.getItem('suara') as Sound) || 'hening')
  const [paused, setPaused] = useState(false)
  const [sec, setSec] = useState(0)
  const [target, setTarget] = useState(() => Number(localStorage.getItem('targetFokus')) || 30)
  const audio = useRef<Ambient | null>(null)
  const chimed = useRef(false)
  const toast = useToast()
  const nav = useNavigate()

  useEffect(() => {
    api.get<BookDetail>(`/api/books/${id}`).then(setD).catch((e) => toast(e.message))
  }, [id, toast])

  // Pewaktu: hitung naik tiap detik selama tidak dijeda.
  useEffect(() => {
    if (paused) return
    const t = window.setInterval(() => setSec((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [paused])

  useEffect(() => {
    if (sec >= target * 60 && !chimed.current) {
      chimed.current = true
      audio.current?.chime()
    }
  }, [sec, target])

  // Layar tidak mati selama mode fokus (kalau browser mendukung).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    navigator.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    return () => { void lock?.release() }
  }, [])

  useEffect(() => {
    audio.current = new Ambient()
    return () => audio.current?.close()
  }, [])

  function pick(s: Sound) {
    setSound(s)
    localStorage.setItem('suara', s)
    if (!paused) audio.current?.play(s)
  }

  function toggle() {
    if (paused) audio.current?.play(sound)
    else audio.current?.stop()
    setPaused(!paused)
  }

  // Browser hanya mengizinkan suara setelah ada ketukan. Ketukan pertama di layar langsung memutar suara pilihan.
  const started = useRef(false)
  function firstTouch() {
    if (started.current || paused) return
    started.current = true
    audio.current?.play(sound)
  }

  if (!d) return <div style={{ minHeight: '100vh', background: 'var(--espresso)' }}><Spinner /></div>
  const b = d.book
  const pct = Math.min(100, (sec / (target * 60)) * 100)

  return (
    <div className="fokus" onPointerDown={firstTouch} style={{ minHeight: '100vh', padding: '18px 22px 28px', background: 'var(--espresso)', color: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 22 }}>
      <button className="back" style={{ color: '#BDBDBD' }} onClick={() => nav(`/buku/${b.id}`)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        Keluar mode fokus
      </button>

      <div className="row" style={{ gap: 14 }}>
        <Cover src={b.coverUrl} title={b.title} w={52} h={78} />
        <div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{b.title}</div>
          <div style={{ fontSize: 13, color: '#BDBDBD', marginTop: 2 }}>{b.currentPage ? `Mulai dari halaman ${b.currentPage}` : 'Mulai dari halaman pertama'}</div>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 260, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.08em', color: '#BDBDBD' }}>{paused ? 'JEDA' : sec >= target * 60 ? 'TARGET TERCAPAI' : 'SEDANG MEMBACA'}</div>
        <div role="timer" aria-live="off" style={{ fontSize: 88, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{clock(sec)}</div>
        <div style={{ width: 220, height: 4, borderRadius: 9, background: '#4E403A' }}>
          <div style={{ width: `${pct}%`, height: '100%', borderRadius: 9, background: '#FFC83D', transition: 'width 1s linear' }} />
        </div>
        <div className="row" style={{ gap: 6 }} role="group" aria-label="Target sesi">
          {TARGETS.map((t) => (
            <button key={t} onClick={() => { setTarget(t); localStorage.setItem('targetFokus', String(t)); chimed.current = sec >= t * 60 }}
              aria-pressed={t === target}
              style={{ height: 32, padding: '0 10px', borderRadius: 99, fontSize: 12, fontWeight: 700, border: `1px solid ${t === target ? '#FFC83D' : '#4E403A'}`, background: 'transparent', color: t === target ? '#FFC83D' : '#BDBDBD' }}>
              {t} mnt
            </button>
          ))}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: '#BDBDBD' }}>Suara suasana</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {SOUNDS.map((s) => {
            const on = s.id === sound
            return (
              <button key={s.id} onClick={() => pick(s.id)} aria-pressed={on}
                style={{ height: 76, borderRadius: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, background: on ? '#FFC83D' : '#3A2E2A', color: on ? 'var(--espresso)' : 'var(--bg)', border: `1px solid ${on ? '#FFC83D' : '#4E403A'}` }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={s.icon} /></svg>
                <span style={{ fontSize: 12, fontWeight: 700 }}>{s.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="row">
        <button onClick={toggle} style={{ flex: 1, height: 56, borderRadius: 16, border: '1px solid #64544C', background: 'transparent', color: 'var(--bg)', fontSize: 15, fontWeight: 800 }}>{paused ? 'Lanjutkan' : 'Jeda'}</button>
        <button onClick={() => nav(`/buku/${b.id}?catat=1&menit=${Math.max(1, Math.round(sec / 60))}`)}
          style={{ flex: 1.4, height: 56, borderRadius: 16, border: 0, background: 'var(--bg)', color: 'var(--espresso)', fontSize: 15, fontWeight: 800 }}>Selesai, catat halaman</button>
      </div>
    </div>
  )
}
