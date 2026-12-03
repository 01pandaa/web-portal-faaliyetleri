/*
 * Ads Takip Paneli — bağlantı ayarları
 *
 * İki değer boşken panel DEMO modunda açılır (örnek verilerle, hiçbir yere bağlanmadan).
 *   SUPABASE_URL      : Supabase > Project Settings > Data API > Project URL
 *   SUPABASE_ANON_KEY : Supabase > Project Settings > API Keys > publishable (anon) anahtar
 *                       (Tarayıcıda görünmesi normaldir; veriyi RLS kuralları korur.
 *                        secret / service_role anahtarını ASLA buraya yazmayın.)
 */
window.WPF_CONFIG = {
  SUPABASE_URL: 'https://uabeahpwhlujxzrsfgfq.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_AnN5Vk6zSyBimAfS8v8DvQ_eCw1O6VB',
  // Boş bırakılırsa SUPABASE_URL + '/functions/v1/ads-takip' kullanılır
  API_BASE: '',
  // Müşteri sitelerine verilecek takip dosyasının adresi
  TRACKER_URL: 'https://www.webportalfaaliyetleri.com/ads-takip/tracker.js'
};
