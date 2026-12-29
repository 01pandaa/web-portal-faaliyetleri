# Lead Outreach Paneli

Adres: `https://www.webportalfaaliyetleri.com/admin/outreach/`

Site statiktir (GitHub Pages). Arayüz `/admin/outreach/` klasöründe, sunucu tarafı bu klasördedir; adı `_` ile
başladığı için yayınlanmaz. Giriş ve Supabase projesi Ads Takip ve Sosyal Medya panelleriyle ortaktır.

| Dosya | Görev |
|---|---|
| `supabase/schema.sql` | `leads`, `campaigns`, `message_logs`, `settings` tabloları; kota ve tekrar kontrolü |
| `supabase/functions/outreach/` | Edge Function (**Verify JWT kapalı**; oturumu ve yönetici rolünü kod doğrular) |
| `.env.example` | Ortam değişkenleri |
| `test/run.mjs` | Gerçek Postgres + PostgREST ile uçtan uca test |

## Kurulum

1. `supabase/schema.sql` dosyasını Supabase > SQL Editor'da çalıştırın (Ads Takip şemasından sonra).
2. `supabase/functions/outreach/` içindeki dört dosyayı `outreach` adıyla, Verify JWT kapalı olarak yayınlayın:
   `supabase functions deploy outreach --no-verify-jwt`
3. Panele ajans yöneticisi hesabıyla girin. Anahtar olmadan **Örnek veri yükle** ya da **CSV / TSV içe aktar** ile deneyin.
4. Google araması için Google Cloud'da **Places API (New)** ve **PageSpeed Insights API**'yi açın, anahtarı bu iki API ile
   sınırlayın, Ayarlar > Bağlantı bilgileri'ne yapıştırın. Google bu aramaları kullanıma göre ücretlendirir; bütçe uyarısı kurun.

## GitHub üzerinden canlıya alma

1. Değişikliği ayrı bir dalda yapın, GitHub'da Pull Request açın.
2. **Merge** ile `main` dalına alın; GitHub Pages siteyi kendiliğinden yayınlar.
3. JS/CSS değiştiyse `index.html` içindeki `?v=` sürümünü artırın.
4. Sunucu kodu GitHub'dan otomatik yayınlanmaz; Kurulum 2. adımı yineleyin.

## Çalışma kuralları

- **Kota:** Türkiye saatine göre günde en çok 10 WhatsApp gönderimi. Veritabanında kilitle sayılır; tarayıcıdan aşılamaz.
- **Tekrar ve kara liste:** Aynı `place_id` ya da telefon ikinci kez eklenmez. Mesaj atılmış ya da kara listedeki
  işletmeye yeniden gönderilemez. Kara liste kalıcıdır.
- **Elle gönderim (varsayılan):** `wa.me` bağlantısı açılır, işletme "Gönderildi" olur. Mesajı WhatsApp'ta siz
  yollarsınız; vazgeçerseniz "Göndermedim, geri al" bir gün içinde hakkı iade eder.
- **API / n8n modu:** Yalnızca "izin verdi" işaretli işletmelere gönderir. Cloud API onaylı şablonu gönderir.
- **Örnek işletmeler:** Bağlantıları kendi hattımıza (0545 194 40 26) açılır.
- **Reklam tespiti:** Google bir işletmenin reklam verip vermediğini bildirmez. Panel yalnızca sitedeki Google Ads
  etiketine bakar; "Google Ads + Çağrı Paketi" etiketi güçlü yorum profilinden üretilir.

## Bilinmesi gereken kısıtlar

- **Google verisi:** Google, `place_id` dışındaki Places içeriğinin (ad, telefon, adres, puan) saklanmasına izin vermez.
  Bu yüzden Google satırlarında yalnızca `place_id`, telefonun geri çevrilemeyen özeti ve kendi analizimiz durur; bilgiler
  her açılışta canlı gelir ve CSV'ye yazılmaz. Aynı kısıt Google'dan veri çeken n8n akışları için de geçerlidir.
  <https://developers.google.com/maps/documentation/places/web-service/policies>
- **Arama başına en çok 60 sonuç** döner. Daha fazlası için ilçe ya da farklı anahtar kelimeyle arayın.
- **WhatsApp:** Meta, işletmelerin ilk mesajdan önce izin almasını ister; elle gönderim de hesabın şikâyet edilmesi ve
  kısıtlanması riskini sıfırlamaz. En güvenlisi önce aramak, izin alınca yazmaktır.
  <https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in>
- **İYS:** Tacir ve esnafa ön onay gerekmez, ancak adresin İYS'ye kaydedilip ret kontrolü yapılması gerekir
  (Yönetmelik md. 6/3 ve 6/6). Panel İYS'ye bağlı değildir; kontrolü siz yapar, kutuyu işaretlersiniz.

## Test

```
PostgREST'i bu şemayla 3055 portunda açın, service_role JWT'sini JWT değişkenine verin:
JWT=... REST=http://127.0.0.1:3055 npm test
```
