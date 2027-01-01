/**
 * Şoför başvurusunun kuralları. Form da Edge Function da bunu kullanır; form
 * hatayı erken göstermek için, fonksiyon istemciye güvenmediği için.
 */

export const VEHICLE_PHOTO_COUNT = 3
export const MAX_EXTRA_DOCUMENTS = 3
export const MAX_FILE_BYTES = 3 * 1024 * 1024
export const ENGLISH_LEVELS = ['none', 'basic', 'good'] as const

/** Antalya ve çevresi: her şoför hepsine fiyat verir. Daha uzun rotalar isteğe bağlı. */
export const REQUIRED_ROUTE_SLUGS = [
  'antalya', 'belek', 'bogazkent', 'kemer', 'side', 'manavgat', 'tekirova', 'kizilagac', 'kumluca',
  'alanya_bati', 'alanya_merkez', 'alanya_dogu',
]

export type DriverApplication = {
  full_name: string
  phone: string
  greeter_phone: string | null
  vehicle_model: string
  vehicle_year: number
  plate: string
  english_level: (typeof ENGLISH_LEVELS)[number]
  has_child_seat: boolean
  route_prices: Record<string, number>
  note: string | null
}

export type DriverApplicationErrors = Partial<Record<keyof DriverApplication | 'consent', string>>

const clean = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ')

/** E.164, ya da numara geçersizse null. Ülke kodu yazılmamışsa Türkiye sayılır. */
export function normalizePhone(value: unknown): string | null {
  const raw = clean(value)
  if (!/^\+?[\d\s().-]+$/.test(raw)) return null
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = `90${digits.slice(1)}`
  else if (!raw.startsWith('+') && /^[2-5]\d{9}$/.test(digits)) digits = `90${digits}`
  // "+90 0532 …" sık yazılan bir hata
  digits = digits.replace(/^900/, '90')
  const valid = digits.startsWith('90') ? /^90[2-5]\d{9}$/.test(digits) : /^[1-9]\d{9,14}$/.test(digits)
  return valid ? `+${digits}` : null
}

/** "07abc123" → "07 ABC 123", Türk plakası değilse null. */
export function normalizePlate(value: unknown): string | null {
  const compact = clean(value).replace(/[\s-]/g, '').replace(/[ıİ]/g, 'I').toUpperCase()
  const match = compact.match(/^(0[1-9]|[1-7]\d|8[01])([A-Z]{1,3})(\d{2,5})$/)
  return match ? `${match[1]} ${match[2]} ${match[3]}` : null
}

/** Form, eksik ya da hatalı kutuyu tek tek işaretlemek için bunu kullanır. */
export function isRoutePriceMissing(slug: string, price: unknown) {
  return REQUIRED_ROUTE_SLUGS.includes(slug) && clean(price) === ''
}

export function isRoutePriceInvalid(price: unknown) {
  if (clean(price) === '') return false
  const euros = Number(price)
  return !Number.isInteger(euros) || euros < 5 || euros > 2000
}

export function routePricesError(prices: Record<string, unknown>): string | undefined {
  if (REQUIRED_ROUTE_SLUGS.some(slug => isRoutePriceMissing(slug, prices[slug]))) {
    return 'Antalya ve çevresindeki bütün rotalara fiyat yaz.'
  }
  const routes = Object.entries(prices)
  if (routes.length > 40 || routes.some(([slug, price]) => !/^[a-z_]{2,40}$/.test(slug) || clean(price) === '' || isRoutePriceInvalid(price))) {
    return 'Fiyatlar 5 ile 2000 € arasında tam sayı olmalı.'
  }
}

export function validateDriverApplication(input: Record<string, unknown>, now = new Date()):
  | { data: DriverApplication; errors: null }
  | { data: null; errors: DriverApplicationErrors } {
  const errors: DriverApplicationErrors = {}

  const fullName = clean(input.full_name)
  if (fullName.length < 5 || fullName.length > 80 || !fullName.includes(' ') || /\d/.test(fullName)) {
    errors.full_name = 'Adını ve soyadını yaz.'
  }
  const phone = normalizePhone(input.phone)
  if (!phone) errors.phone = 'Numarayı kontrol et. Örnek: 0532 123 45 67'
  const greeterPhone = clean(input.greeter_phone) ? normalizePhone(input.greeter_phone) : null
  if (clean(input.greeter_phone) && !greeterPhone) {
    errors.greeter_phone = 'Numarayı kontrol et ya da alanı boş bırak.'
  }

  const vehicleModel = clean(input.vehicle_model)
  if (vehicleModel.length < 3 || vehicleModel.length > 60) errors.vehicle_model = 'Marka ve modeli yaz. Örnek: Mercedes Vito'
  const year = Number(input.vehicle_year)
  const thisYear = now.getFullYear()
  if (!Number.isInteger(year) || year < 1990 || year > thisYear + 1) {
    errors.vehicle_year = `Model yılını dört haneli yaz. Örnek: ${thisYear - 3}`
  }
  const plate = normalizePlate(input.plate)
  if (!plate) errors.plate = 'Plakayı kontrol et. Örnek: 07 ABC 123'

  const englishLevel = ENGLISH_LEVELS.find(level => level === input.english_level)
  if (!englishLevel) errors.english_level = 'İngilizce seviyeni seç.'
  if (typeof input.has_child_seat !== 'boolean') errors.has_child_seat = 'Çocuk koltuğun olup olmadığını seç.'

  const typedPrices = Object(input.route_prices) as Record<string, unknown>
  const priceError = routePricesError(typedPrices)
  if (priceError) errors.route_prices = priceError

  const note = clean(input.note)
  if (note.length > 500) errors.note = 'Not en fazla 500 karakter olabilir.'
  if (input.consent !== true) errors.consent = 'Devam etmek için onay kutusunu işaretle.'

  if (Object.keys(errors).length > 0) return { data: null, errors }
  return {
    errors: null,
    data: {
      full_name: fullName,
      phone: phone!,
      greeter_phone: greeterPhone,
      vehicle_model: vehicleModel,
      vehicle_year: year,
      plate: plate!,
      english_level: englishLevel!,
      has_child_seat: input.has_child_seat as boolean,
      route_prices: Object.fromEntries(Object.entries(typedPrices).map(([slug, price]) => [slug, Number(price)])),
      note: note || null,
    },
  }
}

/** Dosya adına ve istemcinin bildirdiği türe değil, ilk baytlara bakar. */
export const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
