import { useEffect, useMemo, useState } from 'react'
import { Topbar } from '../components/AdminChrome'
import { fmtDetailDate, fmtPrice, todayISO } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Navigate } from '../types'
import { bookableRouteSlugs } from '../../../src/routes.js'
import { locationLabel, whatsappURL } from '../../turkish-formatters.js'
import type { DriverApplication as DriverApplicationInput } from '../../../supabase/functions/_shared/driver-application'

const BUCKET = 'driver-applications'
const LINK_SECONDS = 3600

type DriverApplication = DriverApplicationInput & {
  id: string
  created_at: string
  status: 'new' | 'approved'
  vehicle_photos: string[]
  registration_photo: string
  extra_documents: string[]
}

const ENGLISH_LABELS = { none: 'Bilmiyor', basic: 'Temel', good: 'İyi' }

const filePaths = (driver: DriverApplication) =>
  [...driver.vehicle_photos, driver.registration_photo, ...driver.extra_documents]

/** Açılan sohbette yazılı gelir; yönetici göndermeden önce değiştirebilir. */
export function driverMessage(driver: DriverApplication, route: string) {
  const hello = `Merhaba ${driver.full_name.split(' ')[0]}, Antalya VIP Tourism'den yazıyoruz.`
  if (route) {
    return `${hello} ${locationLabel(route)} transferi için ${driver.plate} plakalı aracınla müsait misin? Kayıtlı fiyatın ${fmtPrice(driver.route_prices[route])} €.`
  }
  return driver.status === 'new'
    ? `${hello} ${driver.vehicle_model} (${driver.plate}) aracınla yaptığın şoför başvurusunu aldık. Birkaç detayı konuşalım mı?`
    : `${hello} Bir transfer için müsait misin?`
}

function DriverCard({ driver, route, links, busy, onApprove, onDelete }: {
  driver: DriverApplication
  route: string
  links: Record<string, string>
  busy: boolean
  onApprove: () => void
  onDelete: () => void
}) {
  const age = Number(todayISO().slice(0, 4)) - driver.vehicle_year
  const prices = Object.entries(driver.route_prices).sort((a, b) => a[1] - b[1])
  return <article className="card driver-app" aria-label={driver.full_name}>
    <div className="driver-app-head">
      <div>
        <h2>{driver.full_name}</h2>
        <p>{driver.vehicle_model} · {driver.vehicle_year} ({age <= 0 ? 'yeni' : `${age} yaşında`}) · <span className="driver-app-plate">{driver.plate}</span></p>
      </div>
      {route
        ? <strong className="driver-app-price">{fmtPrice(driver.route_prices[route])} €</strong>
        : driver.status === 'new' && <span className="badge badge-new">YENİ</span>}
    </div>

    <div className="driver-app-photos">
      {driver.vehicle_photos.map((path, index) => links[path]
        ? <a key={path} href={links[path]} target="_blank" rel="noopener noreferrer"><img src={links[path]} alt={`${driver.plate} araç fotoğrafı ${index + 1}`} loading="lazy" /></a>
        : <span key={path}>Fotoğraf açılamadı</span>)}
    </div>

    <dl className="driver-app-facts">
      <div><dt>Telefon</dt><dd><a href={`tel:${driver.phone}`}>{driver.phone}</a></dd></div>
      <div><dt>Karşılamacı</dt><dd>{driver.greeter_phone
        ? <a href={whatsappURL(driver.greeter_phone)} target="_blank" rel="noopener noreferrer">{driver.greeter_phone}</a>
        : 'Yok'}</dd></div>
      <div><dt>İngilizce</dt><dd>{ENGLISH_LABELS[driver.english_level]}</dd></div>
      <div><dt>Çocuk koltuğu</dt><dd>{driver.has_child_seat ? 'Var' : 'Yok'}</dd></div>
      <div><dt>Belgeler</dt><dd className="driver-app-docs">
        {[driver.registration_photo, ...driver.extra_documents].map((path, index) => {
          const label = index === 0 ? 'Ruhsat' : `Ek belge ${index}`
          return links[path]
            ? <a key={path} href={links[path]} target="_blank" rel="noopener noreferrer">{label}</a>
            : <span key={path}>{label} (açılamadı)</span>
        })}
      </dd></div>
      <div><dt>Başvuru</dt><dd>{fmtDetailDate(driver.created_at.slice(0, 10))}</dd></div>
    </dl>
    {driver.note && <p className="driver-app-note">{driver.note}</p>}

    <details>
      <summary>Rota fiyatları ({prices.length})</summary>
      <ul className="driver-app-prices">
        {prices.map(([slug, price]) => <li key={slug}><span>{locationLabel(slug)}</span><strong>{fmtPrice(price)} €</strong></li>)}
      </ul>
    </details>

    <div className="inbox-actions">
      <a className="inbox-send driver driver-app-message" href={whatsappURL(driver.phone, driverMessage(driver, route))} target="_blank" rel="noopener noreferrer">WhatsApp'tan yaz</a>
      {driver.status === 'new' && <button className="inbox-send" type="button" disabled={busy} onClick={onApprove}>Onayla</button>}
      <button className="inbox-send driver-app-delete" type="button" disabled={busy} onClick={onDelete}>Sil</button>
    </div>
  </article>
}

export default function DriverApplicationsPage({ navigate }: { navigate: Navigate }) {
  const [drivers, setDrivers] = useState<DriverApplication[] | null>(null)
  const [links, setLinks] = useState<Record<string, string>>({})
  const [route, setRoute] = useState('')
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data, error: loadError } = await supabase.from('driver_applications').select('*').order('created_at', { ascending: false })
      if (cancelled) return
      if (loadError) { setError('Başvurular yüklenemedi: ' + loadError.message); return }
      const rows = (data ?? []) as DriverApplication[]
      setDrivers(rows)
      if (rows.length === 0) return
      // Dosyalar özel: bağlantılar bir saat sonra ölür, sayfa yenilenince tazelenir.
      const { data: signed, error: signError } = await supabase.storage.from(BUCKET).createSignedUrls(rows.flatMap(filePaths), LINK_SECONDS)
      if (cancelled) return
      if (signError) { setError('Fotoğraflar yüklenemedi: ' + signError.message); return }
      setLinks(Object.fromEntries((signed ?? []).flatMap(file => file.path && file.signedUrl ? [[file.path, file.signedUrl]] : [])))
    })()
    return () => { cancelled = true }
  }, [])

  const shown = useMemo(() => route
    ? (drivers ?? []).filter(driver => driver.route_prices[route]).sort((a, b) => a.route_prices[route] - b.route_prices[route])
    : drivers ?? [], [drivers, route])

  const approve = async (driver: DriverApplication) => {
    setBusyId(driver.id); setError('')
    const { error: saveError } = await supabase.from('driver_applications').update({ status: 'approved' }).eq('id', driver.id)
    setBusyId('')
    if (saveError) { setError('Onay kaydedilemedi: ' + saveError.message); return }
    setDrivers(current => (current ?? []).map(row => row.id === driver.id ? { ...row, status: 'approved' } : row))
  }

  const remove = async (driver: DriverApplication) => {
    if (!window.confirm(`${driver.full_name} (${driver.plate}) ve yüklediği bütün belgeler kalıcı olarak silinsin mi?`)) return
    setBusyId(driver.id); setError('')
    // Önce dosyalar: satır önce silinirse ruhsat depoda sahipsiz kalır.
    const { error: fileError } = await supabase.storage.from(BUCKET).remove(filePaths(driver))
    const { error: rowError } = fileError ? { error: fileError } : await supabase.from('driver_applications').delete().eq('id', driver.id)
    setBusyId('')
    if (rowError) { setError('Silinemedi: ' + rowError.message); return }
    setDrivers(current => (current ?? []).filter(row => row.id !== driver.id))
  }

  return <>
    <Topbar navigate={navigate} title="Şoför Başvuruları" back="#driver-comms" />
    <div className="driver-comms-page">
      <div className="driver-app-toolbar">
        <label htmlFor="driver-app-route">Rota</label>
        <select id="driver-app-route" className="input" value={route} onChange={event => setRoute(event.target.value)}>
          <option value="">Tümü, en yeni üstte</option>
          {bookableRouteSlugs.filter(slug => drivers?.some(driver => driver.route_prices[slug])).map(slug =>
            <option key={slug} value={slug}>{locationLabel(slug)}, en ucuz üstte</option>)}
        </select>
        <a href="/tr/soforumuz-ol/" target="_blank" rel="noopener noreferrer">Başvuru formunu aç</a>
      </div>
      {error && <p className="driver-link-error" role="alert">{error}</p>}
      {!drivers && !error && <div className="empty">Yükleniyor…</div>}
      {drivers?.length === 0 && <div className="empty">Henüz başvuru yok. Form linkini şoförlere gönder, gelenler burada görünür.</div>}
      <div className="driver-app-list">
        {shown.map(driver => <DriverCard
          key={driver.id} driver={driver} route={route} links={links} busy={busyId === driver.id}
          onApprove={() => void approve(driver)} onDelete={() => void remove(driver)}
        />)}
      </div>
    </div>
  </>
}
