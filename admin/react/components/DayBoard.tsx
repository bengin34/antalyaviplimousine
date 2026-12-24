import { useEffect, useMemo, useRef } from 'react'
import type { TimelineCard } from '../types'
import { fmtTime } from '../lib/format'
import { locationLabel } from '../../turkish-formatters.js'
import { vehicleShortLabel } from '../pages/NewBookingPage'
import { buildDayBoard } from '../pages/day-board'

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(Math.round(minutes) % 60).padStart(2, '0')}`

/** Satırda yer dar: havalimanı burada hep AYT. */
const shortPlace = (location?: string | null) => location === 'airport' ? 'AYT' : locationLabel(location)

function routeText(card: TimelineCard) {
  return card.trip_type === 'daily_chauffeur'
    ? 'Günlük kiralama'
    : `${shortPlace(card.pickup_location)} → ${shortPlace(card.dropoff_location)}`
}

/** Seçili günün işlerini saat ekseninde, araç satırlarıyla gösterir. */
export function DayBoard({ days, date, onDateChange, cards, nowMinutes, onOpen }: {
  days: Array<[date: string, label: string]>
  date: string
  onDateChange: (date: string) => void
  cards: TimelineCard[]
  /** Bugün görüntüleniyorsa İstanbul saati (dakika); değilse null. */
  nowMinutes: number | null
  onOpen: (card: TimelineCard) => void
}) {
  const board = useMemo(() => buildDayBoard(cards), [cards])
  const scroller = useRef<HTMLDivElement>(null)
  const nowLine = useRef<HTMLDivElement>(null)
  const span = board.to - board.from
  const at = (minutes: number) => `${((minutes - board.from) / span) * 100}%`
  const showNow = nowMinutes !== null && nowMinutes >= board.from && nowMinutes <= board.to

  // Telefonda eksen ekrandan uzundur: açılışta "şimdi" görünür olsun.
  useEffect(() => {
    if (!scroller.current) return
    scroller.current.scrollLeft = nowLine.current ? nowLine.current.offsetLeft - 60 : 0
  }, [date, showNow])

  const fleet = [...new Set(board.lanes.map(lane => lane.vehicle))]
    .map(vehicle => `${board.lanes.filter(lane => lane.vehicle === vehicle).length} ${vehicleShortLabel(vehicle)}`)
    .join(' + ')
  const hours = Array.from({ length: span / 60 + 1 }, (_, index) => board.from + index * 60)

  return <section className="day-board" aria-labelledby="day-board-title">
    <div className="day-board-head">
      <div>
        <h2 id="day-board-title">Gün akışı</h2>
        <p>{board.lanes.length ? <>Yaklaşık araç ihtiyacı: <strong>{fleet}</strong></> : 'Saati belli transfer yok'}</p>
      </div>
      <div className="budget-periods" role="group" aria-label="Gün seçimi">
        {days.map(([value, label]) => <button key={value} type="button" className={value === date ? 'active' : ''} aria-pressed={value === date} onClick={() => onDateChange(value)}>{label}</button>)}
      </div>
    </div>
    {board.lanes.length > 0 && <div className="day-board-scroll" ref={scroller}>
      <div className="day-board-grid" style={{ minWidth: `${72 + (span / 60) * 68}px` }}>
        <div className="day-board-track day-board-hours" aria-hidden="true">
          {hours.map(hour => <span key={hour} style={{ insetInlineStart: at(hour) }}>{clock(hour)}</span>)}
        </div>
        {board.lanes.map((lane, laneIndex) => {
          const number = board.lanes.slice(0, laneIndex + 1).filter(other => other.vehicle === lane.vehicle).length
          return <div className="day-board-lane" key={`${lane.vehicle}-${number}`}>
            <div className="day-board-vehicle">{vehicleShortLabel(lane.vehicle)} {number}</div>
            <div className="day-board-track" style={{ backgroundSize: `${100 / (span / 60)}% 100%` }}>
              {lane.jobs.map((job, index) => {
                const next = lane.jobs[index + 1]?.start ?? board.to
                const room = next - job.start
                const { card } = job
                const label = `${fmtTime(card._displayTime)}–${clock(job.end)} · ${routeText(card)} · ${card.customer_name}`
                return <button
                  key={`${card.booking_ref}-${card._isReturn}`}
                  type="button"
                  className={`day-board-job${card.status === 'completed' ? ' is-done' : ''}${lane.vehicle === 'vito' ? '' : ' is-large'}`}
                  style={{ insetInlineStart: at(job.start), width: `${(room / span) * 100}%` }}
                  title={label}
                  aria-label={label}
                  onClick={() => onOpen(card)}
                >
                  <span className="day-board-job-text"><strong>{fmtTime(card._displayTime)}</strong> {routeText(card)}</span>
                  <span className="day-board-bar" style={{ width: `${Math.min(100, ((job.end - job.start) / room) * 100)}%` }} />
                </button>
              })}
              {showNow && <div className="day-board-now" ref={laneIndex === 0 ? nowLine : undefined} style={{ insetInlineStart: at(nowMinutes) }} />}
            </div>
          </div>
        })}
      </div>
    </div>}
    {board.untimed.length > 0 && <div className="day-board-untimed">
      <span>Saati eksik:</span>
      {board.untimed.map(card => <button key={`${card.booking_ref}-${card._isReturn}`} type="button" onClick={() => onOpen(card)}>{card.customer_name} · {routeText(card)}</button>)}
    </div>}
    {board.lanes.length > 0 && <p className="day-board-note">Tahmin: inişten sonra 45 dk, bölge yol süreleri ve işler arası boş dönüş hesaba katılır. Gerçek araç ataması değildir.</p>}
  </section>
}
