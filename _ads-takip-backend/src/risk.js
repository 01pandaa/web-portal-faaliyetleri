// Risk puanlama: User-Agent çözümleme, bot / VPN sinyalleri ve kural değerlendirme.
// Bu dosya saf fonksiyonlardan oluşur (ağ / veritabanı erişimi yok), test edilebilir.

const BOT_UA = /(bot\b|crawler|spider|scrapy|headless|phantomjs|selenium|puppeteer|playwright|python-requests|python-urllib|aiohttp|httpx|curl\/|wget\/|libwww|go-http-client|okhttp|java\/|apache-httpclient|node-fetch|axios|postmanruntime|httpclient|lighthouse|pingdom|uptimerobot|semrush|ahrefs|mj12|dotbot|bytespider|petalbot)/i;

/** User-Agent'tan cihaz / tarayıcı / işletim sistemi */
export function parseUA(ua = '') {
  const s = String(ua);
  let os = 'Bilinmiyor';
  if (/windows nt/i.test(s)) os = 'Windows';
  else if (/android/i.test(s)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(s)) os = 'iOS';
  else if (/mac os x/i.test(s)) os = 'macOS';
  else if (/cros/i.test(s)) os = 'ChromeOS';
  else if (/linux/i.test(s)) os = 'Linux';

  let browser = 'Bilinmiyor';
  if (/edg(e|a|ios)?\//i.test(s)) browser = 'Edge';
  else if (/opr\/|opera/i.test(s)) browser = 'Opera';
  else if (/yabrowser/i.test(s)) browser = 'Yandex';
  else if (/samsungbrowser/i.test(s)) browser = 'Samsung Internet';
  else if (/firefox|fxios/i.test(s)) browser = 'Firefox';
  else if (/chrome|crios/i.test(s)) browser = 'Chrome';
  else if (/safari/i.test(s)) browser = 'Safari';

  let device = 'Masaüstü';
  if (/ipad|tablet|sm-t\d|android(?!.*mobile)/i.test(s)) device = 'Tablet';
  else if (/mobi|iphone|ipod|android/i.test(s)) device = 'Mobil';

  return { device, browser, os };
}

/** Bot / otomasyon sinyalleri → neden kodları (boşsa temiz) */
export function botSignals(ua, client = {}) {
  const reasons = [];
  if (!ua || ua.length < 20) reasons.push('ua_missing');
  else if (BOT_UA.test(ua)) reasons.push('ua_bot');
  if (client.wd === true) reasons.push('webdriver');
  if (ua && ua.length >= 20 && !BOT_UA.test(ua)) {
    if (Number(client.sw) === 0 || Number(client.sh) === 0) reasons.push('no_screen');
    if (Number(client.langs) === 0 && !client.lang) reasons.push('no_language');
  }
  return reasons;
}

// Barındırma / VPN sağlayıcılarına ait bilinen ağlar (ASN). Ev ve mobil internet
// aboneleri bu ağlardan çıkmaz; buradan gelen reklam tıklaması büyük olasılıkla
// VPN, proxy ya da sunucu kaynaklıdır. Liste sezgiseldir, %100 kapsayıcı değildir.
const DATACENTER_ASNS = new Set([
  16509, 14618, 8987,          // Amazon AWS
  396982,                      // Google Cloud
  8075,                        // Microsoft Azure
  14061,                       // DigitalOcean
  16276,                       // OVH
  24940, 213230,               // Hetzner
  63949,                       // Akamai / Linode
  20473,                       // Vultr
  9009,                        // M247 (VPN altyapısı)
  60068, 212238,               // Datacamp / CDN77 (VPN altyapısı)
  13335,                       // Cloudflare (WARP)
  36351,                       // IBM SoftLayer
  45102, 37963,                // Alibaba Cloud
  132203, 45090,               // Tencent Cloud
  51167,                       // Contabo
  62240,                       // Clouvider
  136787, 207137,              // PacketHub (NordVPN altyapısı)
  202425, 49981, 53667, 46606, 29802, 62904, 55286, 8100, 35916, 40676, 398101, 31898,
]);
const DATACENTER_ORG = /\b(hosting|vpn|proxy|data ?cent(er|re)|server|vps|colo(cation)?|cloud)\b/i;

export function isDatacenter(asn, asOrg) {
  if (asn && DATACENTER_ASNS.has(Number(asn))) return true;
  return !!asOrg && DATACENTER_ORG.test(asOrg);
}

const POINTS = { off: 0, flag: 40, block: 100 };
export const SUSPICIOUS_THRESHOLD = 40;

/**
 * Kuralları değerlendirir.
 * @param rules  protection_rules satırı
 * @param s      { clicksInWindow, bounces24h, botReasons[], datacenter, dupGclid }
 *               clicksInWindow: pencere içindeki tıklama sayısı (bu tıklama DAHİL)
 * @returns { score 0-100, reasons[], status: clean|suspicious, shouldBlock }
 */
export function evaluate(rules, s) {
  let score = 0;
  const reasons = [];

  if (rules.freq_action !== 'off' && s.clicksInWindow > rules.freq_max_clicks) {
    score += POINTS[rules.freq_action];
    reasons.push(`freq:${s.clicksInWindow}/${rules.freq_window_minutes}dk`);
  }
  if (rules.bot_action !== 'off' && s.botReasons && s.botReasons.length) {
    score += POINTS[rules.bot_action];
    reasons.push(...s.botReasons.map((r) => `bot:${r}`));
  }
  if (rules.vpn_action !== 'off' && s.datacenter) {
    score += POINTS[rules.vpn_action];
    reasons.push('vpn_datacenter');
  }
  if (rules.bounce_action !== 'off' && s.bounces24h >= rules.bounce_repeat_count) {
    score += POINTS[rules.bounce_action];
    reasons.push(`bounce:${s.bounces24h}x`);
  }
  // Aynı gclid'in yeniden kullanılması (yenileme / kopyalanmış bağlantı): bilgi amaçlı, hafif sinyal
  if (s.dupGclid) { score += 10; reasons.push('gclid_duplicate'); }

  score = Math.min(100, score);
  return {
    score,
    reasons,
    status: score >= SUSPICIOUS_THRESHOLD ? 'suspicious' : 'clean',
    shouldBlock: !!rules.auto_block_enabled && score >= rules.block_threshold,
  };
}
