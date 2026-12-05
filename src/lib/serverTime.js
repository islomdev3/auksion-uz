import { supabase } from '@/lib/supabase/client';

// Foydalanuvchi soati noto'g'ri bo'lishi mumkin (telefon vaqtini o'zgartirish,
// vaqt mintaqasi xatosi). Auksion tugash vaqti esa bazada — hisoblagich shu
// vaqtga tayanishi kerak. `server_now()` mavjud bo'lmasa (migratsiya hali
// qo'llanmagan bo'lsa), ofset 0 bo'lib qoladi va lokal soat ishlatiladi.
let offsetMs = 0;
// Funksiya bazada hali yo'q bo'lsa (migratsiya qo'llanmaguncha) har daqiqada
// 404 so'rov yubormaymiz — bir marta urinib, keyin lokal soatga qaytamiz.
let unavailable = false;

export async function syncServerTime() {
  if (unavailable) return false;
  const startedAt = Date.now();
  const { data, error } = await supabase.rpc('server_now');
  if (error) {
    if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || '')) {
      unavailable = true;
    }
    return false;
  }
  if (!data) return false;

  const serverMs = new Date(data).getTime();
  if (!Number.isFinite(serverMs)) return false;

  // So'rov ketish-kelish vaqtining yarmini hisobga olamiz.
  const halfTrip = (Date.now() - startedAt) / 2;
  offsetMs = serverMs - (startedAt + halfTrip);
  return true;
}

export function serverNowMs() {
  return Date.now() + offsetMs;
}

export function getServerOffsetMs() {
  return offsetMs;
}
