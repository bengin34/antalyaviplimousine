import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const linkFor = (token: string) => `${window.location.origin}/admin/#seyahatler/${token}`

/** Şoförün şifresiz seyahat sayfasının linki: oluştur, gönder, yenile. */
export function DriverLinkPanel() {
  const [token, setToken] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('driver_access').select('token').maybeSingle().then(({ data, error: err }) => {
      if (err) setError('Şoför linki yüklenemedi: ' + err.message)
      else setToken(data?.token ?? null)
    })
  }, [])

  const issue = async () => {
    if (token && !window.confirm('Eski link hemen kapanır, yeni linki tekrar göndermen gerekir. Devam edilsin mi?')) return
    setBusy(true)
    const next = crypto.randomUUID()
    const { error: err } = await supabase.from('driver_access').upsert({ id: 1, token: next, updated_at: new Date().toISOString() })
    setBusy(false)
    if (err) { setError('Link kaydedilemedi: ' + err.message); return }
    setError('')
    setCopied(false)
    setToken(next)
  }

  const copy = async (link: string) => {
    try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setError('Kopyalanamadı, WhatsApp ile gönder.') }
  }

  const link = token ? linkFor(token) : ''
  return <section className="driver-link-panel">
    <h2>Şifresiz seyahat sayfası</h2>
    <p>Linki bilen herkes yaklaşan seyahatleri ve müşteri telefonlarını görür. Yalnızca şoföre gönder.</p>
    {error && <p role="alert" className="driver-link-error">{error}</p>}
    {token === null && <button type="button" disabled={busy} onClick={() => void issue()}>Link oluştur</button>}
    {token && <div className="driver-link-actions">
      <a href={`https://wa.me/?text=${encodeURIComponent(`Seyahatlerin burada. Linki kimseyle paylaşma:\n${link}`)}`} target="_blank" rel="noopener noreferrer">WhatsApp'tan gönder</a>
      <button type="button" onClick={() => void copy(link)}>{copied ? 'Kopyalandı' : 'Linki kopyala'}</button>
      <a href={link} target="_blank" rel="noopener noreferrer">Sayfayı aç</a>
      <button type="button" disabled={busy} onClick={() => void issue()}>Linki yenile</button>
    </div>}
  </section>
}
