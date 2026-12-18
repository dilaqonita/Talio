// auth.tsx — data pemilik rak (tanpa akun; dikenali lewat cookie) untuk seluruh aplikasi.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, type Me } from './api'

interface AuthState {
  me: Me | null
  loading: boolean
  setMe: (m: Me | null) => void
  refresh: () => Promise<void>
  start: () => Promise<Me>
}

const AuthCtx = createContext<AuthState>(null!)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setMe(await api.get<Me>('/api/me'))
    } catch {
      setMe(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const onExpired = () => setMe(null)
    window.addEventListener('sesi-habis', onExpired)
    return () => window.removeEventListener('sesi-habis', onExpired)
  }, [refresh])

  // Tombol "Mulai": server membuat rak baru untuk browser ini.
  const start = useCallback(async () => {
    const m = await api.post<Me>('/api/auth/start')
    setMe(m)
    return m
  }, [])

  return <AuthCtx.Provider value={{ me, loading, setMe, refresh, start }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
