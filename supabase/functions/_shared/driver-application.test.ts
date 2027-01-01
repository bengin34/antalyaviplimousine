import { describe, expect, test } from 'vitest'
import { bookableRouteSlugs, routeCatalog } from '../../../src/routes.js'
import { isJpeg, normalizePhone, normalizePlate, REQUIRED_ROUTE_SLUGS, validateDriverApplication } from './driver-application'

const nearby = Object.fromEntries(REQUIRED_ROUTE_SLUGS.map(slug => [slug, '35']))

const valid = {
  full_name: '  Mehmet   Yılmaz ', phone: '0532 123 45 67', greeter_phone: '',
  vehicle_model: 'Mercedes Vito', vehicle_year: '2022', plate: '07abc123',
  english_level: 'basic', has_child_seat: false, route_prices: { ...nearby, kas: '150' },
  note: '', consent: true,
}
const now = new Date('2027-01-01T12:00:00Z')
const errorsOf = (patch: Record<string, unknown>) => Object.keys(validateDriverApplication({ ...valid, ...patch }, now).errors ?? {})

describe('driver application rules', () => {
  test('cleans what a driver types into what the admin stores', () => {
    expect(validateDriverApplication(valid, now)).toEqual({
      errors: null,
      data: {
        full_name: 'Mehmet Yılmaz', phone: '+905321234567', greeter_phone: null,
        vehicle_model: 'Mercedes Vito', vehicle_year: 2022, plate: '07 ABC 123',
        english_level: 'basic', has_child_seat: false, route_prices: { ...Object.fromEntries(REQUIRED_ROUTE_SLUGS.map(slug => [slug, 35])), kas: 150 }, note: null,
      },
    })
  })

  test.each([
    ['532 123 45 67', '+905321234567'], ['+90 0532 123 45 67', '+905321234567'],
    ['00905321234567', '+905321234567'], ['0242 123 45 67', '+902421234567'], ['+49 170 1234567', '+491701234567'],
    ['0532 123 45', null], ['abc', null], ['', null],
  ])('phone %s → %s', (typed, stored) => expect(normalizePhone(typed)).toBe(stored))

  test.each([
    ['07 abc 123', '07 ABC 123'], ['07-bıl-45', '07 BIL 45'], ['34A12345', '34 A 12345'],
    ['82 ABC 123', null], ['ABC 123', null],
  ])('plate %s → %s', (typed, stored) => expect(normalizePlate(typed)).toBe(stored))

  test('names the field that is wrong', () => {
    expect(errorsOf({ full_name: 'Mehmet' })).toEqual(['full_name'])
    expect(errorsOf({ greeter_phone: '12' })).toEqual(['greeter_phone'])
    expect(errorsOf({ vehicle_year: '22' })).toEqual(['vehicle_year'])
    expect(errorsOf({ english_level: null })).toEqual(['english_level'])
    expect(errorsOf({ has_child_seat: undefined })).toEqual(['has_child_seat'])
    expect(errorsOf({ consent: 'on' })).toEqual(['consent'])
    expect(errorsOf({ note: 'a'.repeat(501) })).toEqual(['note'])
  })

  test('rejects missing, fractional and out-of-range prices and made-up routes', () => {
    const { belek: _, ...withoutBelek } = nearby
    for (const route_prices of [{}, null, withoutBelek, { ...nearby, belek: ' ' }, { ...nearby, belek: '45,5' }, { ...nearby, belek: '0' }, { ...nearby, kas: 9999 }, { ...nearby, '<b>': 40 }]) {
      expect(errorsOf({ route_prices })).toEqual(['route_prices'])
    }
  })

  test('requires exactly the routes up to 140 km, with Alanya asked in its three parts', () => {
    const near = bookableRouteSlugs.filter(slug => slug !== 'alanya' && routeCatalog[slug].distanceKm <= 140)
    expect([...REQUIRED_ROUTE_SLUGS].sort()).toEqual([...near].sort())
  })

  test('accepts every route the site sells', () => {
    expect(errorsOf({ route_prices: Object.fromEntries(bookableRouteSlugs.map(slug => [slug, 50])) })).toEqual([])
  })

  test('recognises a JPEG by its bytes', () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true)
    expect(isJpeg(new TextEncoder().encode('<svg>'))).toBe(false)
    expect(isJpeg(new Uint8Array())).toBe(false)
  })
})
