// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { offsetISO } from '../lib/format'
import type { TimelineCard } from '../types'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../lib/supabase', () => ({ supabase: { rpc } }))
import DriverTripsPage, { cashLine } from './DriverTripsPage'

afterEach(cleanup)

const trip = (over: object) => ({
  booking_ref: 'A1', status: 'confirmed', trip_type: 'one_way', created_at: '2026-01-01T00:00:00Z',
  customer_name: 'Eski Misafir', customer_phone: '+491701234567', hotel_name: 'Rixos', pickup_location: 'airport',
  dropoff_location: 'belek', pickup_date: offsetISO(1), pickup_time: '10:00:00', flight_arrival_time: null,
  guests: 2, vehicle_type: 'vito', payment_method: 'cash', price_eur: 45, notes: null, ...over,
})

test('lists upcoming legs only and can narrow to new trips', async () => {
  rpc.mockResolvedValue({ error: null, data: [
    trip({}),
    trip({ booking_ref: 'B2', customer_name: 'Yeni Misafir', created_at: new Date().toISOString(), trip_type: 'round_trip',
      pickup_date: offsetISO(-3), return_date: offsetISO(4), return_pickup_time: '08:15:00', price_eur: 110 }),
  ] })
  render(<DriverTripsPage token="t" />)
  await screen.findByText('Eski Misafir')
  expect(rpc).toHaveBeenCalledWith('driver_trips', { p_token: 't' })
  // Geçmiş gidiş bacağı görünmez, yalnızca dönüş kalır.
  expect(screen.getAllByText('Yeni Misafir')).toHaveLength(1)
  expect(screen.getByText('08:15')).toBeInTheDocument()
  expect(screen.getByText('Nakit al: €55')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Yeni (1)' }))
  expect(screen.queryByText('Eski Misafir')).not.toBeInTheDocument()
})

test.each([[{ error: null, data: null }], [{ error: { code: '22P02' }, data: null }]])('a dead link says so', async response => {
  rpc.mockResolvedValue(response)
  render(<DriverTripsPage token="t" />)
  expect(await screen.findByText('Bu link artık çalışmıyor')).toBeInTheDocument()
})

test('a network failure is not mistaken for a dead link', async () => {
  rpc.mockResolvedValue({ error: { code: '', message: 'fetch failed' }, data: null })
  render(<DriverTripsPage token="t" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Seyahatler açılamadı')
})

test('card trips never tell the driver to collect money', () => {
  expect(cashLine({ payment_method: 'card', price_eur: 45, trip_type: 'one_way' } as TimelineCard)).toBe('Kartla ödeme, nakit alınmaz')
})
