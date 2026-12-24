import { useCallback, useEffect, useState } from 'react'
import { fmtDetailDate, fmtPrice, fmtSyncTime, fmtTime, offsetISO, todayISO } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Booking, TimelineCard } from '../types'
import { bookingHotelEnds, internationalPhone, isReturnJourney, navigationURLs, whatsappURL } from '../../turkish-formatters.js'
import { dropoffDisplay, pickupDisplay } from '../../driver-message.js'
import { vehicleShortLabel } from './NewBookingPage'
import { expandRoundTrips } from './timeline-logic'

const NEW_FOR_MS = 48 * 3_600_000
const REFRESH_MS = 5 * 60_000

const isNew = (card: Booking, now = Date.now()) => now - Date.parse(card.created_at) < NEW_FOR_MS

/** Şoförün müşteriden alacağı para. Kartlı ödemede sunucu tutarı hiç göndermez. */
export function cashLine(card: TimelineCard) {
  if (card.payment_method !== 'cash') return 'Kartla ödeme, nakit alınmaz'
  const price = Number(card.price_eur) || 0
  if (card.trip_type === 'round_trip') return `Nakit al: €${fmtPrice(price / 2)}`
  if (card.trip_type === 'land_of_legends' && card._isReturn) return 'Ücret sabah gidişte alınır'
  if (card.trip_type === 'daily_chauffeur' && Number(card._hireDayCount) > 1) return `Nakit, tüm günlerin toplamı: €${fmtPrice(price)}`
  return `Nakit al: €${fmtPrice(price)}`
}

function dayLabel(date: string) {
  if (date === todayISO()) return `Bugün, ${fmtDetailDate(date)}`
  if (date === offsetISO(1)) return `Yarın, ${fmtDetailDate(date)}`
  return fmtDetailDate(date)
}

function loadLabel(card: TimelineCard) {
  const count = (value: unknown, label: string) => Number(value) ? `${Number(value)} ${label}` : ''
  const ages = card.child_ages?.length ? ` (yaş: ${card.child_ages.join(', ')})` : ''
  return [
    `${card.guests} kişi`, vehicleShortLabel(card.vehicle_type), count(card.luggage_count, 'bagaj'),
    count(card.golf_bag_count, 'golf çantası'), count(card.stroller_count, 'bebek arabası'),
    Number(card.child_seat_count) ? `${card.child_seat_count} çocuk koltuğu${ages}` : '',
  ].filter(Boolean).join(' · ')
}

function TripCard({ card }: { card: TimelineCard }) {
  const booking = card._sourceBooking
  const isDaily = card.trip_type === 'daily_chauffeur'
  const hotels = bookingHotelEnds(booking)
  const directions = navigationURLs({
    originValue: card.pickup_location, originAddress: card.pickup_address,
    destinationValue: card.dropoff_location, destinationAddress: card.dropoff_address,
    originHotelName: card._isReturn ? hotels.dropoffHotel : hotels.pickupHotel,
    destinationHotelName: card._isReturn ? hotels.pickupHotel : hotels.dropoffHotel,
  }).google
  const flightTime = card._flightDepartureTime
    ? `, kalkış ${fmtTime(card._flightDepartureTime)}`
    : card.flight_arrival_time ? `, iniş ${fmtTime(card.flight_arrival_time)}` : ''
  const tags = [
    isNew(card) && 'Yeni', isReturnJourney(card) && 'Dönüş', card.status === 'pending' && 'Onay bekliyor',
    card.status === 'completed' && 'Tamamlandı', isDaily && `Günlük kiralama ${card._hireDayNumber}/${card._hireDayCount}`,
  ].filter(Boolean)

  return <li className={`trip${card.status === 'completed' ? ' trip-done' : ''}`}>
    <div className="trip-head">
      <strong className="trip-time">{card._displayTime ? fmtTime(card._displayTime) : 'Saat yok'}</strong>
      <span className="trip-tags">{tags.map(tag => <span key={String(tag)} data-new={tag === 'Yeni' || undefined}>{tag}</span>)}</span>
    </div>
    <dl className="trip-route">
      <dt>Alış</dt><dd>{pickupDisplay(booking, card._isReturn)}</dd>
      <dt>Varış</dt><dd>{isDaily ? 'Esnek güzergâh' : dropoffDisplay(booking, card._isReturn)}</dd>
      {card.flight_number && <><dt>Uçuş</dt><dd>{card.flight_number}{flightTime}</dd></>}
      <dt>Misafir</dt><dd>{card.customer_name}<small>{loadLabel(card)}</small></dd>
      {card.notes?.trim() && <><dt>Not</dt><dd>{card.notes.trim()}</dd></>}
    </dl>
    <p className="trip-cash">{cashLine(card)}</p>
    <div className="trip-actions">
      <a href={`tel:${internationalPhone(card.customer_phone)}`}>Ara</a>
      <a href={whatsappURL(card.customer_phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      {!isDaily && <a href={directions} target="_blank" rel="noopener noreferrer">Yol tarifi</a>}
    </div>
  </li>
}

/** Şifresiz şoför sayfası. Yetki linkteki token'dır; bkz. driver_trips migration'ı. */
export default function DriverTripsPage({ token }: { token: string }) {
  const [trips, setTrips] = useState<Booking[] | null>(null)
  const [problem, setProblem] = useState<'' | 'link' | 'network'>('')
  const [syncedAt, setSyncedAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [onlyNew, setOnlyNew] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('driver_trips', { p_token: token })
    setLoading(false)
    // 22P02: linkin kopyalanırken kırpılmış hâli uuid değildir.
    if (error?.code === '22P02' || (!error && data === null)) { setTrips(null); setProblem('link'); return }
    if (error) { setProblem('network'); return }
    setProblem('')
    setTrips(data as Booking[])
    setSyncedAt(fmtSyncTime())
  }, [token])

  useEffect(() => {
    // Ana ekrana eklenince simgenin altında bu ad görünür.
    document.title = 'Seyahatler'
    void load()
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, REFRESH_MS)
    return () => { document.removeEventListener('visibilitychange', refresh); window.clearInterval(timer) }
  }, [load])

  if (problem === 'link') return <main className="trips-page"><h1>Bu link artık çalışmıyor</h1><p>Engin'den yeni link isteyin.</p></main>

  const today = todayISO()
  const cards = expandRoundTrips(trips ?? []).filter(card => card._displayDate >= today)
  const newCount = cards.filter(card => isNew(card)).length
  const visible = onlyNew ? cards.filter(card => isNew(card)) : cards
  const days = [...new Set(visible.map(card => card._displayDate))]

  return <main className="trips-page">
    <header className="trips-top">
      <h1>Seyahatler</h1>
      <button type="button" disabled={loading} onClick={() => void load()}>{loading ? 'Yenileniyor…' : 'Yenile'}</button>
    </header>
    {problem === 'network' && <p className="trips-problem" role="alert">{trips ? `Bağlantı yok. Liste saat ${syncedAt} hâli.` : 'Seyahatler açılamadı. İnterneti kontrol edip Yenile\'ye basın.'}</p>}
    {!trips ? !problem && <p>Yükleniyor…</p> : <>
      <div className="trips-filter" role="group" aria-label="Liste">
        <button type="button" aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>Hepsi ({cards.length})</button>
        <button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>Yeni ({newCount})</button>
      </div>
      {days.length === 0 && <p>{onlyNew ? 'Son 2 günde yeni seyahat eklenmedi.' : 'Yaklaşan seyahat yok.'}</p>}
      {days.map(date => <section key={date}>
        <h2>{dayLabel(date)}</h2>
        <ul>{visible.filter(card => card._displayDate === date).map(card =>
          <TripCard key={`${card.booking_ref}-${card._isReturn}-${card._hireDayNumber ?? 0}`} card={card} />)}</ul>
      </section>)}
      {!problem && <p className="trips-synced">Son güncelleme {syncedAt}</p>}
    </>}
  </main>
}
