import type { TimelineCard } from '../types'
import { pickupRuleFor } from '../../../src/airport-pickup.js'
import { betweenRegionsKm } from '../../../supabase/functions/_shared/transfer-graph.js'

/** İnişten misafirin araca binmesine kadar geçen tipik süre (pasaport + bagaj). */
const LANDING_TO_CAR_MIN = 45
/** Aynı bölgede iki otel arası. */
const SAME_REGION_MIN = 15
const DAY_MIN = 24 * 60

export interface BoardJob {
  card: TimelineCard
  /** Günün başından itibaren dakika. */
  start: number
  end: number
}

export interface BoardLane {
  vehicle: string
  jobs: BoardJob[]
}

export interface DayBoard {
  lanes: BoardLane[]
  untimed: TimelineCard[]
  /** Tam saate yuvarlanmış eksen sınırları (dakika). */
  from: number
  to: number
}

function minutesOf(time?: string | null) {
  const match = /^(\d{2}):(\d{2})/.exec(time ?? '')
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function driveMinutes(from: string, to: string) {
  if (from === to) return from === 'airport' ? 0 : SAME_REGION_MIN
  if (from === 'airport' || to === 'airport') return pickupRuleFor(from === 'airport' ? to : from)!.driveMin
  // Sahil yolunda 1 km kabaca 1 dakika. Bölgesi bilinmeyen uç için bir saat sayılır.
  return betweenRegionsKm(from, to) ?? 60
}

/** Land of Legends Kadriye'de: yol süresi Belek ile aynı. */
const place = (location?: string | null) => location === 'land_of_legends' ? 'belek' : location || 'hotel'

function jobFor(card: TimelineCard): BoardJob | null {
  const start = minutesOf(card._displayTime)
  if (start === null) return null
  // Günlük kiralamada araç gün boyu misafirde kalır.
  if (card.trip_type === 'daily_chauffeur') return { card, start, end: DAY_MIN }
  const from = place(card.pickup_location)
  const wait = from === 'airport' ? LANDING_TO_CAR_MIN : 0
  return { card, start, end: start + wait + driveMinutes(from, place(card.dropoff_location)) }
}

/**
 * Bir günün işlerini araçlara yayar: her satır, sıradaki işe yetişebilen tek
 * bir araçtır. Satır sayısı o gün gereken araç sayısının tahminidir.
 *
 * shortcut: geceden sarkan işleri ve gerçek plaka atamalarını bilmez; araç
 * ataması kayda girildiğinde satırlar plakaya göre kurulmalı.
 */
export function buildDayBoard(cards: TimelineCard[]): DayBoard {
  const jobs: BoardJob[] = []
  const untimed: TimelineCard[] = []
  for (const card of cards) {
    const job = jobFor(card)
    if (job) jobs.push(job)
    else untimed.push(card)
  }
  jobs.sort((a, b) => a.start - b.start)

  const lanes: BoardLane[] = []
  for (const job of jobs) {
    const pickup = place(job.card.pickup_location)
    // Yetişebilen araçlardan en az boş bekleyeni seçilir.
    let best: BoardLane | null = null
    let bestReady = -1
    for (const lane of lanes) {
      if (lane.vehicle !== job.card.vehicle_type) continue
      const last = lane.jobs[lane.jobs.length - 1]
      const ready = last.end + driveMinutes(place(last.card.dropoff_location), pickup)
      if (ready <= job.start && ready > bestReady) { best = lane; bestReady = ready }
    }
    if (best) best.jobs.push(job)
    else lanes.push({ vehicle: job.card.vehicle_type, jobs: [job] })
  }
  lanes.sort((a, b) => a.vehicle.localeCompare(b.vehicle) || a.jobs[0].start - b.jobs[0].start)

  const from = jobs.length ? Math.floor(jobs[0].start / 60) * 60 : 0
  const to = jobs.length ? Math.ceil(Math.max(...jobs.map(job => job.end)) / 60) * 60 : 0
  return { lanes, untimed, from, to }
}
