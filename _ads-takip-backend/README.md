# Ads Sahte Tıklama Engelleme ve Takip Paneli — Kurulum

Bu klasör panelin **sunucu tarafıdır**. Adı `_` ile başladığı için GitHub Pages tarafından
yayınlanmaz. Panelin arayüzü `/ads-takip/` klasöründedir.

Tek bir servis kullanılır: **Supabase** (veritabanı + giriş + API işlevi + zamanlanmış iş).

```
Müşteri sitesi                Supabase
┌──────────────┐  /api/track  ┌───────────────────────────────────────────────┐
│ tracker.js   │ ───────────▶ │ Edge Function "ads-takip"                     │
└──────────────┘              │   IP'yi okur, kuralları uygular, puanlar      │──▶ Google Ads API
Panel (GitHub Pages)          │   eşik aşılırsa IP'yi kampanyadan hariç tutar │    (IpBlockInfo)
┌──────────────┐  işlemler    │ Postgres: users, ads_accounts, click_logs,    │
│ /ads-takip/  │ ───────────▶ │   blocked_ips, protection_rules  (+ RLS)      │
│              │ ◀─ okuma ─── │ Auth: e-posta bağlantısı / şifre ile giriş    │
└──────────────┘              │ pg_cron: dakikalık kuyruk, gecelik temizlik   │
                              └───────────────────────────────────────────────┘
```

| Dosya | Görev |
|---|---|
| `sql/schema.sql` | Tablolar, RLS kuralları, yardımcı fonksiyonlar |
| `sql/google-tiklama.sql` | Google'ın tıklama raporu ve karşılaştırma (schema.sql'den sonra çalıştırılır) |
| `sql/cron.sql` | Zamanlanmış işler (dakikalık kuyruk, gecelik log temizliği) |
| `supabase/functions/ads-takip/index.ts` | **Supabase'e yapıştırılan tek dosya** (otomatik üretilir) |
| `src/*.js` | İşlevin kaynak kodu; değişiklikten sonra `python3 build.py` ile yeniden üretilir |
| `test/run.mjs` | Sahte Supabase + Google Ads ile uçtan uca mantık testi (`node test/run.mjs`) |

## Kurulum

### 1) Proje
supabase.com'da proje açın (bölge: Frankfurt). *Project URL* ve *publishable (anon)* anahtarı
`ads-takip/assets/config.js` dosyasına yazılır.

### 2) Veritabanı
SQL Editor'da sırayla çalıştırın: `sql/schema.sql`, sonra `sql/cron.sql`
(`PROJE_KODU` yerine kendi proje kodunuzu yazarak).

### 3) API işlevi
*Edge Functions > Deploy a new function > Via Editor*
- Ad: `ads-takip`
- `supabase/functions/ads-takip/index.ts` dosyasının tamamını yapıştırın, **Deploy**.
- İşlevin *Details* sekmesinde **Verify JWT** seçeneğini **kapatın** (takip kodu oturumsuz
  çağırır; yönetim uçları oturumu kod içinde ayrıca doğrular).
- Denetim: `https://PROJE_KODU.supabase.co/functions/v1/ads-takip/api/health`

### 4) Giriş ayarları
*Authentication > URL Configuration*
- Site URL: `https://www.webportalfaaliyetleri.com/ads-takip/panel.html`
- Redirect URLs: `https://www.webportalfaaliyetleri.com/ads-takip/**`

*Authentication > Sign In / Providers > Email*: "Allow new users to sign up" **kapalı**.

İlk ajans yöneticisi: *Authentication > Users > Add user* ile e-postanızı ekleyin, sonra:

```sql
insert into public.users (id, email, full_name, role)
select id, email, 'Ajans Yöneticisi', 'agency_admin'
from auth.users where email = 'siz@ornek.com'
on conflict (id) do update set role = 'agency_admin';
```

### 5) Google Ads bağlantısı
*Edge Functions > Secrets* altına:

| Ad | Nereden |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console > Kimlik bilgileri > OAuth istemcisi (Web uygulaması). Yönlendirme URI'si `/api/health` çıktısındaki `oauth_redirect_uri` değeridir. |
| `GOOGLE_ADS_DEVELOPER_TOKEN` | Google Ads yönetici (MCC) hesabı > Yönetici > API Merkezi. Canlı hesaplar için **Temel erişim** onayı gerekir. |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID` *(isteğe bağlı)* | Ajans MCC kimliği |
| `IPINFO_TOKEN` *(isteğe bağlı)* | ipinfo.io ücretsiz hesabı. Tanımlı değilse VPN / veri merkezi kuralı ve ülke sütunu çalışmaz. |

## Bilinmesi gerekenler

- **Sınanma durumu:** Kod, bu klasördeki testlerle (sahte Supabase ve sahte Google Ads sunucusu)
  ve şema gerçek PostgreSQL 16 üzerinde doğrulandı. Gerçek Supabase projesi ve canlı Google Ads
  hesabıyla ilk kez kurulum sırasında çalıştırılacak.
- **Ziyaretçi IP'si:** İşlev IP'yi istek başlıklarından okur. Kurulumda `/api/whoami` adresini
  açıp gösterilen IP'nin kendi IP'nizle aynı olduğunu doğrulayın.
- **Şifreleme anahtarı:** OAuth belirteçleri ve maskeli IP'ler, `APP_SECRET` gizli değeri
  tanımlıysa onunla, değilse projenin service_role anahtarından türetilen anahtarla şifrelenir.
  Bu anahtar değişirse bağlı hesapların yeniden "Google ile bağla" yapması gerekir.
- **Giriş e-postaları:** Supabase'in yerleşik e-posta servisi saatte yalnızca birkaç e-posta
  gönderir. Çok müşterili kullanımda *Authentication > Emails > SMTP* altına kendi SMTP
  bilgilerinizi girin.
- **VPN tespiti sezgiseldir:** Konut tipi proxy'leri yakalamaz; kurumsal VPN kullanan gerçek
  ziyaretçiyi işaretleyebilir.
- **Mobil IP'ler:** Operatörler çok sayıda aboneyi aynı IP'den çıkarır. Süreli engel (30 gün
  gibi) gerçek müşterileri engelleme riskini azaltır.
- **500 limiti:** Google Ads'teki gerçek sayıya göre hesaplanır; yer açmak için yalnızca panelin
  eklediği kayıtlar çıkarılır.
- **Hesap silme:** Panelden silinen hesabın Google Ads'teki hariç tutmaları yerinde kalır.
