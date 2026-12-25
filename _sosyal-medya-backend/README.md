# Sosyal Medya Paneli — sunucu tarafı

Bu klasör panelin **sunucu tarafıdır**. Adı `_` ile başladığı için GitHub Pages tarafından
yayınlanmaz. Arayüz `/sosyal-medya/` klasöründedir. Giriş, kullanıcılar ve Supabase projesi
Ads Takip paneliyle ortaktır.

| Dosya | Görev |
|---|---|
| `sql/schema.sql` | Tablolar (`sm_*`), RLS kuralları, `sosyal-medya` dosya deposu, dakikalık zamanlanmış iş |
| `supabase/functions/sosyal-medya/` | Edge Function (**Verify JWT kapalı**). `index.ts` giriş ve yönlendirme; `meta.ts`, `youtube.ts`, `tiktok.ts`, `linkedin.ts` platform bağlantıları; `sync.ts` ölçüm eşitleme; `queue.ts` yayın kuyruğu; `util.ts`, `db.ts`, `env.ts` ortak yardımcılar. Yayınlarken klasördeki tüm dosyalar birlikte gönderilir. |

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
| Instagram, Facebook | Çalışıyor: bağlantı, analiz ve hikâye yayını gerçek hesapla denendi (Meta uygulaması Geliştirme modunda) |
| YouTube | Kod hazır, gerçek hesapla denenmedi. Google Cloud projesi + OAuth istemcisi gerekir. Kanal istatistikleri, YouTube Analytics günlük raporu, video yükleme |
| TikTok | Kod hazır, gerçek hesapla denenmedi. TikTok for Developers uygulaması (Sandbox) gerekir. Takipçi sayısı, video bazında sayılar, video paylaşımı (dosya yükleme yoluyla) |
| LinkedIn | Kod hazır, gerçek hesapla denenmedi. Kişisel profil: yalnızca paylaşım (Sign In with LinkedIn + Share on LinkedIn ürünleri). Analiz yok; erişim belirteci 60 günde sona erer ve yenilenemez, hesap yeniden bağlanır. Şirket sayfası için Community Management API başvurusu ve ayrı bir uygulama gerekir |

YouTube ve TikTok erişim belirteçleri kısa ömürlüdür; `sm_account_tokens.refresh_enc` ile kendiliğinden yenilenir.
Yenileme başarısız olursa hesap "yeniden bağlanmalı" durumuna geçer.

## Bilinmesi gerekenler

- **Sınanma durumu:** Instagram ve Facebook gerçek hesapla çalışıyor. YouTube ve TikTok kodu sahte servislerle
  uçtan uca sınandı (belirteç yenileme, eşitleme, yayın kuyruğu); gerçek API çağrıları ilk bağlantıda çalışacak.
- **YouTube:** Google OAuth uygulaması "Test" durumunda kalırsa yenileme belirteci 7 günde düşer; "Üretimde" olmalı.
  Denetlenmemiş projeden yüklenen videoları YouTube gizli tutabilir; bu durumda gönderinin sonucunda not görünür.
- **TikTok:** Sandbox ve denetlenmemiş uygulama yalnızca gizli (yalnızca ben) paylaşabilir. Günlük erişim verisi yoktur.
- **Graph API sürümü:** Varsayılan `v25.0`. Değiştirmek için `wpf_settings` tablosuna
  `sm_graph_version` anahtarı eklenir (örn. `v27.0`).
- **Müşteri hesapları:** Başkasına ait hesapları bağlamak için Meta uygulama incelemesi gerekir.
  Tablolar ve RLS kuralları müşteri bazlı ayrımı şimdiden destekler (`sm_accounts.user_id`).
- **Giriş e-postası:** Supabase'in izinli yönlendirme adresi `/ads-takip/**` olduğu için e-postadaki
  bağlantı `/ads-takip/sosyal.html` ara sayfasına döner; o da bu panele yönlendirir.
