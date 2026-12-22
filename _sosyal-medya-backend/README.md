# Sosyal Medya Paneli — sunucu tarafı

Bu klasör panelin **sunucu tarafıdır**. Adı `_` ile başladığı için GitHub Pages tarafından
yayınlanmaz. Arayüz `/sosyal-medya/` klasöründedir. Giriş, kullanıcılar ve Supabase projesi
Ads Takip paneliyle ortaktır.

| Dosya | Görev |
|---|---|
| `sql/schema.sql` | Tablolar (`sm_*`), RLS kuralları, `sosyal-medya` dosya deposu, dakikalık zamanlanmış iş |
| `supabase/functions/sosyal-medya/index.ts` | Edge Function: hesap bağlama (OAuth), ölçüm eşitleme, gönderi yayınlama. **Verify JWT kapalı.** |

## Nasıl çalışır

- **Hesap bağlama:** Hesaplar sayfasında Meta uygulama kimliği ve gizli anahtarı girilir
  (gizli anahtar `wpf_settings.sm_meta_app_secret_enc` içinde şifreli saklanır). "Facebook ile bağla"
  girişinden dönen sayfa belirteçleri `sm_account_tokens` tablosunda şifreli tutulur; bu tabloya
  tarayıcıdan erişilemez.
- **Analiz:** Saat başı her hesabın son 3 günü, ilk bağlantıda son 30 günü çekilir
  (`sm_metrics_daily`, `sm_media`). Meta'nın kaldırdığı bir ölçüm tüm eşitlemeyi bozmaz; alınamayan
  ölçüm hesabın durum notunda görünür.
- **Gönderi takvimi:** Panel gönderiyi `sm_posts` + `sm_post_targets` tablolarına yazar. Dakikalık iş
  zamanı gelenleri yayınlar. Instagram videoları işlenirken hedef "işleniyor" durumunda bekler ve
  sonraki turlarda yeniden denenir (en çok 30 tur).
- **Görseller:** Tarayıcıda JPEG'e çevrilip `sosyal-medya` deposuna yüklenir. Depo herkese açık
  okunur, çünkü Instagram ve Facebook dosyayı bu adresten çeker.

## Platform durumu

| Platform | Durum |
|---|---|
| Instagram, Facebook | Hazır (Meta uygulaması Geliştirme modunda, uygulamada rolü olan hesaplar için) |
| YouTube, TikTok, LinkedIn | Sıradaki aşama; tablo yapısı bu platformları şimdiden kabul eder |

## Bilinmesi gerekenler

- **Sınanma durumu:** Arayüz sahte verilerle tarayıcıda sınandı; işlevin sağlık ucu canlıda yanıt
  veriyor. Meta Graph API çağrıları (bağlantı, ölçüm, yayın) gerçek bir Meta uygulamasıyla ilk kez
  hesap bağlanırken çalışacak.
- **Graph API sürümü:** Varsayılan `v25.0`. Değiştirmek için `wpf_settings` tablosuna
  `sm_graph_version` anahtarı eklenir (örn. `v27.0`).
- **Müşteri hesapları:** Başkasına ait hesapları bağlamak için Meta uygulama incelemesi gerekir.
  Tablolar ve RLS kuralları müşteri bazlı ayrımı şimdiden destekler (`sm_accounts.user_id`).
- **Giriş e-postası:** Supabase'in izinli yönlendirme adresi `/ads-takip/**` olduğu için e-postadaki
  bağlantı `/ads-takip/sosyal.html` ara sayfasına döner; o da bu panele yönlendirir.
