// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ from: vi.fn(), remove: vi.fn(), calls: [] as string[] }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: mocks.from,
    storage: {
      from: () => ({
        createSignedUrls: (paths: string[]) => Promise.resolve({ data: paths.map(path => ({ path, signedUrl: `https://files.test/${path}`, error: null })), error: null }),
        remove: mocks.remove,
      }),
    },
  },
}))

import DriverApplicationsPage from './DriverApplicationsPage'

const driver = (id: string, full_name: string, route_prices: Record<string, number>, status = 'new') => ({
  id, created_at: '2027-01-01T10:00:00Z', status, full_name, phone: '+905321234567', greeter_phone: null,
  vehicle_model: 'Mercedes Vito', vehicle_year: 2022, plate: '07 ABC 123', english_level: 'good', has_child_seat: true,
  route_prices, note: null, vehicle_photos: [`${id}/arac-1.jpg`, `${id}/arac-2.jpg`, `${id}/arac-3.jpg`],
  registration_photo: `${id}/ruhsat.jpg`, extra_documents: [],
})

beforeEach(() => {
  mocks.calls = []
  mocks.remove.mockReset().mockImplementation(() => { mocks.calls.push('files'); return Promise.resolve({ error: null }) })
  mocks.from.mockReturnValue({
    select: () => ({ order: () => Promise.resolve({ error: null, data: [
      driver('a', 'Ali Kaya', { belek: 45 }), driver('b', 'Mehmet Yılmaz', { belek: 35, side: 50 }, 'approved'), driver('c', 'Veli Ak', { side: 60 }),
    ] }) }),
    update: (values: { status: string }) => ({ eq: (_: string, id: string) => { mocks.calls.push(`${values.status} ${id}`); return Promise.resolve({ error: null }) } }),
    delete: () => ({ eq: (_: string, id: string) => { mocks.calls.push(`row ${id}`); return Promise.resolve({ error: null }) } }),
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const open = async () => {
  render(<DriverApplicationsPage navigate={vi.fn()} />)
  return screen.findByRole('article', { name: 'Ali Kaya' })
}
const messageOf = (card: HTMLElement) =>
  decodeURIComponent(within(card).getByRole('link', { name: "WhatsApp'tan yaz" }).getAttribute('href') ?? '')

describe('DriverApplicationsPage', () => {
  test('picking a route keeps its drivers, cheapest first, and puts the price in the message', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Rota'), { target: { value: 'belek' } })

    const cards = screen.getAllByRole('article')
    expect(cards.map(card => card.getAttribute('aria-label'))).toEqual(['Mehmet Yılmaz', 'Ali Kaya'])
    expect(messageOf(cards[0])).toContain('wa.me/905321234567?text=Merhaba Mehmet')
    expect(messageOf(cards[0])).toContain('Belek transferi için 07 ABC 123 plakalı aracınla müsait misin? Kayıtlı fiyatın 35 €.')
  })

  test('approving saves the status and drops the button', async () => {
    const card = await open()
    fireEvent.click(within(card).getByRole('button', { name: 'Onayla' }))
    await waitFor(() => expect(within(card).queryByRole('button', { name: 'Onayla' })).toBeNull())
    expect(mocks.calls).toEqual(['approved a'])
  })

  test('deleting removes the documents before the row', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const card = await open()
    fireEvent.click(within(card).getByRole('button', { name: 'Sil' }))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Ali Kaya' })).toBeNull())
    expect(mocks.remove).toHaveBeenCalledWith(['a/arac-1.jpg', 'a/arac-2.jpg', 'a/arac-3.jpg', 'a/ruhsat.jpg'])
    expect(mocks.calls).toEqual(['files', 'row a'])
  })

  test('if the documents cannot be deleted the row stays', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.remove.mockResolvedValue({ error: { message: 'ağ hatası' } })
    const card = await open()
    fireEvent.click(within(card).getByRole('button', { name: 'Sil' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Silinemedi: ağ hatası')
    expect(mocks.calls).toEqual([])
    expect(card).toBeInTheDocument()
  })
})
