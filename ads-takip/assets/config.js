/*
 * Ads Takip Paneli — bağlantı ayarları
 *
 * Bu üç değer boşken panel DEMO modunda açılır (örnek verilerle, hiçbir yere bağlanmadan).
 * Kurulumdan sonra doldurun:
 *   SUPABASE_URL      : Supabase > Project Settings > API > Project URL
 *   SUPABASE_ANON_KEY : Supabase > Project Settings > API > anon / public anahtar
 *                       (Tarayıcıda görünmesi normaldir; veriyi RLS kuralları korur.
 *                        service_role anahtarını ASLA buraya yazmayın.)
 *   API_BASE          : Cloudflare Worker adresi (sonda / olmadan)
 */
window.WPF_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  API_BASE: '',
  // Müşteri sitelerine verilecek takip dosyasının adresi
  TRACKER_URL: 'https://www.webportalfaaliyetleri.com/ads-takip/tracker.js'
};
