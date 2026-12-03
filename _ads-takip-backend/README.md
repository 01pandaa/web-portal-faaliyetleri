# Ads Sahte Tıklama Engelleme ve Takip Paneli — Kurulum

Bu klasör panelin **sunucu tarafıdır**. Adı `_` ile başladığı için GitHub Pages tarafından
yayınlanmaz; yalnızca depoda durur. Panelin arayüzü `/ads-takip/` klasöründedir.

## Mimari

```
Müşteri sitesi                 Cloudflare Worker (API)                Supabase
┌──────────────┐  POST /api/track  ┌──────────────────────────┐   ┌───────────────────┐
│ tracker.js   │ ───────────────▶ │ IP'yi bağlantıdan okur    │──▶│ click_logs        │
│ (gclid,cihaz)│                   │ kuralları uygular, puanlar│   │ blocked_ips       │
└──────────────┘                   │ eşik aşılırsa IP'yi engeller  │ protection_rules  │
                                   └───────────┬──────────────┘   │ ads_accounts      │
Panel (GitHub Pages)                           │                  │ users (+ Auth)    │
┌──────────────┐  okuma (RLS)                  ▼                  └───────────────────┘
│ /ads-takip/  │ ───────────────▶ Supabase     Google Ads API
│              │  işlemler ──────▶ Worker      CampaignCriterionService → IpBlockInfo
└──────────────┘                               (kampanya > Hariç tutulan IP adresleri)
```

| Dosya | Görev |
|---|---|
| `sql/schema.sql` | Tablolar, RLS kuralları, yardımcı fonksiyonlar |
| `src/index.js` | Yönlendirme, `/api/track`, müşteri/hesap yönetimi, OAuth dönüşü, cron |
| `src/risk.js` | User-Agent çözümleme, bot/VPN sinyalleri, risk puanı |
| `src/blocker.js` | Engelleme kuyruğu, Google Ads'e yazma, 500 limiti için FIFO |
| `src/googleads.js` | Google Ads API (REST) ve OAuth istemcisi |
| `src/db.js`, `src/util.js` | Supabase erişimi; şifreleme, IP işlemleri |
| `test/run.mjs` | Sahte Supabase + Google Ads ile uçtan uca mantık testi (`node test/run.mjs`) |

## Ön koşullar

1. **Supabase** hesabı (ücretsiz plan yeterli).
2. **Cloudflare** hesabı (Workers ücretsiz planı yeterli; çok hesaplı kullanımda ücretli plan önerilir).
3. **Google Ads API geliştirici belirteci (developer token)** — yönetici (MCC) hesabınızda
   *Yönetici > API Merkezi*. Canlı müşteri hesaplarına yazabilmek için belirtecin en az
   **Temel erişim (Basic access)** onayı almış olması gerekir; "Test hesabı" düzeyindeki belirteç
   yalnızca test hesaplarında çalışır. Onay Google tarafından verilir ve birkaç iş günü sürebilir.
4. **Google Cloud OAuth istemcisi** — Google Cloud Console'da bir proje açın, *Google Ads API*'yi
   etkinleştirin, *Kimlik bilgileri > OAuth istemci kimliği > Web uygulaması* oluşturun.
   Yetkili yönlendirme URI'si: `https://WORKER_ADRESINIZ/api/oauth/callback`

## Kurulum adımları

### 1) Veritabanı
Supabase > SQL Editor'da `sql/schema.sql` dosyasının tamamını çalıştırın. Ardından:

- *Authentication > Sign In / Providers* altında **yeni kullanıcı kaydını (sign-up) kapatın**.
- *Authentication > Users > Add user* ile kendi e-postanızı ekleyin, sonra SQL Editor'da:

```sql
insert into public.users (id, email, full_name, role)
select id, email, 'Ajans Yöneticisi', 'agency_admin'
from auth.users where email = 'siz@ornek.com'
on conflict (id) do update set role = 'agency_admin';
```

### 2) Worker
```bash
cd _ads-takip-backend
npx wrangler@latest login
# wrangler.toml içindeki [vars] bölümünü doldurun (SUPABASE_URL, API_BASE_URL …)

npx wrangler@latest secret put SUPABASE_SERVICE_ROLE_KEY   # Supabase > Settings > API > service_role
npx wrangler@latest secret put SUPABASE_ANON_KEY           # Supabase > Settings > API > anon
npx wrangler@latest secret put APP_SECRET                  # rastgele 40+ karakter: openssl rand -hex 32
npx wrangler@latest secret put GOOGLE_CLIENT_ID
npx wrangler@latest secret put GOOGLE_CLIENT_SECRET
npx wrangler@latest secret put GOOGLE_ADS_DEVELOPER_TOKEN

npx wrangler@latest deploy
```

İlk dağıtımda Worker'ın adresi (`https://wpf-ads-takip-api.<hesap>.workers.dev`) görünür.
Bu adresi `wrangler.toml` içindeki `API_BASE_URL` alanına ve Google OAuth yönlendirme URI'sine
yazıp yeniden `deploy` edin.

> `APP_SECRET` OAuth belirteçlerini ve maskeli IP'leri şifreler. Değiştirirseniz bağlı
> hesapların yeniden "Google ile bağla" yapması gerekir. Kaybetmeyin, paylaşmayın.

### 3) Panel
`ads-takip/assets/config.js` dosyasını doldurun (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `API_BASE`)
ve depoya gönderin. Boş bırakıldığı sürece panel **demo modunda** örnek verilerle açılır.

### 4) Müşteri ekleme akışı
1. Panel > **Yeni müşteri hesabı** (giriş e-postası, geçici şifre, Müşteri Kimliği).
2. Satırdaki **Google ile bağla** — hesaba erişimi olan Google kullanıcısıyla izin verin.
   Müşteri hesaplarına MCC üzerinden erişiyorsanız hesaba *Yönetici (MCC) Kimliği*ni de girin.
3. **Kurallar ve Takip Kodu** sayfasından scripti alıp müşterinin sitesine ekleyin,
   izleme şablonunu Google Ads'e tanımlayın.

## Bilinmesi gerekenler

- **Sınanma durumu:** Kod, bu klasördeki testlerle (sahte Supabase ve sahte Google Ads sunucusu)
  ve şema gerçek PostgreSQL 16 üzerinde doğrulandı. Gerçek Supabase projesi, Cloudflare ve canlı
  Google Ads hesabıyla henüz çalıştırılmadı; ilk kurulumda bir test hesabıyla deneyin.
- **Alt istek sınırı:** Workers ücretsiz planı istek başına 50 dış çağrıya izin verir. Bu yüzden
  kuyruk dakikada `MAX_ACCOUNTS_PER_RUN` (varsayılan 2) hesap işler. Onlarca hesapta ücretli plana
  geçip bu değeri yükseltin.
- **VPN tespiti sezgiseldir:** IP'nin ağı bilinen barındırma/VPN sağlayıcılarıyla karşılaştırılır
  (`src/risk.js`). Konut tipi proxy'leri yakalamaz; kurumsal VPN kullanan gerçek ziyaretçiyi
  işaretleyebilir.
- **IP hariç tutmanın sınırı:** Mobil operatörler çok sayıda aboneyi aynı IP'den çıkarır (CGNAT).
  Bir mobil IP'yi engellemek o IP'yi paylaşan gerçek müşterilere de reklamı kapatır. Süreli engel
  (30 gün gibi) bu riski azaltır.
- **500 limiti:** Sınır Google Ads'teki gerçek sayıya göre hesaplanır (elle eklenenler dahil).
  Yer açmak için yalnızca panelin eklediği kayıtlar çıkarılır.
- **Hesap silme:** Panelden silinen hesabın Google Ads'teki hariç tutmaları yerinde kalır.
- **Eski takip kodu:** Sitede ayrıca `bot-tiklama-engelleme` deposundan yüklenen eski bir
  `tracker.js` var. Bu panelden bağımsızdır; ikisi aynı sayfada sorunsuz çalışır.
