import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { clientIp, consumeRateLimit } from '../_shared/client-ip.ts'
import {
  isJpeg,
  MAX_EXTRA_DOCUMENTS,
  MAX_FILE_BYTES,
  validateDriverApplication,
  VEHICLE_PHOTO_COUNT,
} from '../_shared/driver-application.ts'
import { notifyOperator } from '../_shared/operator-email.ts'

const BUCKET = 'driver-applications'
const MAX_BODY_BYTES = (VEHICLE_PHOTO_COUNT + 1 + MAX_EXTRA_DOCUMENTS) * MAX_FILE_BYTES + 64 * 1024

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)
  // Gövde belleğe alınmadan önce.
  if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) return jsonResponse({ error: 'Fotoğraflar çok büyük.' }, 413)

  let form: FormData
  let input: Record<string, unknown>
  try {
    form = await req.formData()
    input = Object(JSON.parse(String(form.get('application'))))
  } catch {
    return jsonResponse({ error: 'Başvuru okunamadı.' }, 400)
  }

  const { data: application, errors } = validateDriverApplication(input)
  if (errors) return jsonResponse({ error: Object.values(errors)[0] }, 400)

  const photos = form.getAll('vehicle_photo')
  const registration = form.getAll('registration_photo')
  const extras = form.getAll('extra_document')
  if (photos.length !== VEHICLE_PHOTO_COUNT || registration.length !== 1 || extras.length > MAX_EXTRA_DOCUMENTS) {
    return jsonResponse({ error: '3 araç fotoğrafı ve ruhsat fotoğrafı gerekli.' }, 400)
  }

  const id = crypto.randomUUID()
  const uploads: Array<{ path: string; bytes: Uint8Array }> = []
  const named: Array<[string, FormDataEntryValue]> = [
    ...photos.map((file, index): [string, FormDataEntryValue] => [`arac-${index + 1}`, file]),
    ['ruhsat', registration[0]],
    ...extras.map((file, index): [string, FormDataEntryValue] => [`belge-${index + 1}`, file]),
  ]
  for (const [name, file] of named) {
    if (!(file instanceof File) || file.size > MAX_FILE_BYTES) {
      return jsonResponse({ error: 'Fotoğraflardan biri çok büyük ya da okunamadı.' }, 400)
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!isJpeg(bytes)) return jsonResponse({ error: 'Fotoğraflar JPEG olmalı.' }, 400)
    uploads.push({ path: `${id}/${name}.jpg`, bytes })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  // Sayaç çalışmıyorsa da reddet: bu uç nokta dosya saklıyor.
  const ip = clientIp(req)
  if (!ip || (await consumeRateLimit(supabase, 'driver-application', ip, 10, 3600)) !== true) {
    return jsonResponse({ error: 'Bu bağlantıdan çok fazla başvuru geldi. Bir saat sonra tekrar dene.' }, 429)
  }

  const bucket = supabase.storage.from(BUCKET)
  const paths = uploads.map(upload => upload.path)
  try {
    for (const { path, bytes } of uploads) {
      const { error } = await bucket.upload(path, bytes, { contentType: 'image/jpeg' })
      if (error) throw error
    }
    const { error } = await supabase.from('driver_applications').insert({
      id,
      ...application,
      vehicle_photos: paths.slice(0, VEHICLE_PHOTO_COUNT),
      registration_photo: paths[VEHICLE_PHOTO_COUNT],
      extra_documents: paths.slice(VEHICLE_PHOTO_COUNT + 1),
    })
    if (error) throw error
  } catch (error) {
    console.error('Driver application failed', error)
    // Satırı olmayan ruhsat fotoğrafı depoda kalmasın.
    const { error: cleanupError } = await bucket.remove(paths)
    if (cleanupError) console.error('Driver application cleanup failed', { id, cleanupError })
    return jsonResponse({ error: 'Başvuru kaydedilemedi. Biraz sonra tekrar dene.' }, 500)
  }

  const notification = notifyOperator(`Yeni şoför başvurusu: ${application.full_name}`, {
    'Ad soyad': application.full_name,
    Telefon: application.phone,
    Araç: `${application.vehicle_model} (${application.vehicle_year})`,
    Plaka: application.plate,
    Panel: 'https://antalyaviptourism.com/admin/#driver-applications',
  })
  const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void } }).EdgeRuntime
  if (edgeRuntime) edgeRuntime.waitUntil(notification)
  else await notification

  return jsonResponse({ ok: true })
})
