import { describe, expect, test } from 'vitest'
import type { TimelineCard } from '../types'
import { buildDayBoard } from './day-board'

const card = (ref: string, time: string | null, pickup: string, dropoff: string, extra: Partial<TimelineCard> = {}) => ({
  booking_ref: ref, _displayTime: time, pickup_location: pickup, dropoff_location: dropoff,
  vehicle_type: 'vito', trip_type: 'one_way', status: 'confirmed', ...extra,
}) as TimelineCard

const refs = (cards: TimelineCard[]) => buildDayBoard(cards).lanes.map(lane => lane.jobs.map(job => job.card.booking_ref))

describe('buildDayBoard', () => {
  test('one vehicle chains a drop-off in Belek with the next pick-up there', () => {
    // İniş 09:00 + 45 dk + Belek yolu ≈ 10:25; 11:00'deki dönüşe yetişir.
    expect(refs([card('A', '09:00', 'airport', 'belek'), card('B', '11:00', 'belek', 'airport')])).toEqual([['A', 'B']])
  })

  test('counts the empty drive between two jobs, not just the overlap', () => {
    // A biter ~10:25 Belek'te; 11:00'de Alanya'da olamaz.
    expect(refs([card('A', '09:00', 'airport', 'belek'), card('B', '11:00', 'alanya', 'airport')])).toEqual([['A'], ['B']])
  })

  test('never moves a job between vehicle types', () => {
    const lanes = buildDayBoard([
      card('A', '09:00', 'airport', 'belek', { vehicle_type: 'vclass' }),
      card('B', '18:00', 'belek', 'airport'),
    ]).lanes
    expect(lanes.map(lane => lane.vehicle)).toEqual(['vclass', 'vito'])
  })

  test('a daily hire keeps its vehicle for the rest of the day', () => {
    expect(refs([
      card('HIRE', '09:00', 'belek', '', { trip_type: 'daily_chauffeur' }),
      card('B', '20:00', 'belek', 'airport'),
    ])).toEqual([['HIRE'], ['B']])
  })

  test('lists jobs without a time instead of dropping them', () => {
    const board = buildDayBoard([card('A', null, 'airport', 'side')])
    expect(board.untimed.map(item => item.booking_ref)).toEqual(['A'])
    expect(board.lanes).toEqual([])
  })
})
