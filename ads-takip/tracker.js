/*!
 * Web Portal Faaliyetleri — Ads Takip (tracker.js)
 *
 * Müşteri sitesinin <head> etiketine eklenir:
 *   <script src="https://www.webportalfaaliyetleri.com/ads-takip/tracker.js"
 *           data-site-key="SITE_KEY" data-api="https://API_ADRESI" async></script>
 *
 * Ne yapar?
 *  - URL'deki Google Ads tıklama kimliğini (gclid / gbraid / wbraid) ve kampanya
 *    parametrelerini okur, cihaz sinyalleriyle birlikte /api/track adresine yollar.
 *  - Ziyaretçi sayfadan ayrılırken kalma süresini bildirir (hemen çıkma tespiti).
 *  - Ziyaretçinin IP adresini TARAYICI göndermez; sunucu bağlantıdan kendisi okur.
 *
 * Çerez ve kalıcı kimlik kullanmaz. Yalnızca sekme ömürlü sessionStorage'a
 * "bu tıklama gönderildi" işareti yazar (sayfa yenilemesi yeni tıklama sayılmasın diye).
 */
(function () {
  'use strict';
  if (window.__wpfAdsTracker) return;
  window.__wpfAdsTracker = true;

  var script = document.currentScript || (function () {
    var s = document.querySelectorAll('script[data-site-key]');
    return s[s.length - 1];
  })();
  if (!script) return;

  var SITE_KEY = script.getAttribute('data-site-key');
  var API = (script.getAttribute('data-api') || '').replace(/\/+$/, '');
  var TRACK_ALL = script.getAttribute('data-all') === '1'; // gclid'siz ziyaretleri de gönder
  if (!SITE_KEY || !API) return;
  var ENDPOINT = API + '/api/track';

  function param(q, name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)', 'i').exec(q);
    if (!m) return null;
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')).slice(0, 255) || null; }
    catch (e) { return m[1].slice(0, 255) || null; }
  }
  function store(key, val) {
    try {
      if (val === undefined) return window.sessionStorage.getItem(key);
      window.sessionStorage.setItem(key, val);
    } catch (e) { /* gizli mod vb. */ }
    return null;
  }

  var q = location.search || '';
  var clickId = param(q, 'gclid'), clickType = clickId ? 'gclid' : null;
  if (!clickId) { clickId = param(q, 'gbraid'); clickType = clickId ? 'gbraid' : null; }
  if (!clickId) { clickId = param(q, 'wbraid'); clickType = clickId ? 'wbraid' : null; }

  // Reklam tıklaması değilse (ve "tümünü izle" kapalıysa) hiçbir şey gönderme
  if (!clickId && !TRACK_ALL) return;

  // Aynı sekmede aynı tıklama (yenileme / geri tuşu) tekrar gönderilmez
  var sentKey = 'wpf_ads_' + (clickId || 'visit');
  if (store(sentKey) === '1') return;
  store(sentKey, '1');

  var nav = window.navigator || {};
  var scr = window.screen || {};
  var tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}

  var payload = {
    t: 'hit',
    k: SITE_KEY,
    cid: clickId,
    ct: clickType,
    camp: param(q, 'campaignid'),
    adg: param(q, 'adgroupid'),
    kw: param(q, 'keyword'),
    url: (location.origin + location.pathname).slice(0, 500),
    ref: (document.referrer || '').slice(0, 500),
    sw: scr.width || 0,
    sh: scr.height || 0,
    lang: nav.language || '',
    langs: (nav.languages && nav.languages.length) || 0,
    tz: tz,
    wd: nav.webdriver === true,                 // otomasyon (Selenium, Puppeteer…) sinyali
    tp: nav.maxTouchPoints || 0,
    hc: nav.hardwareConcurrency || 0
  };

  var startedAt = Date.now();
  var interactions = 0;
  var hitId = null;
  var leaveSent = false;

  function countInteraction() { interactions++; }
  ['scroll', 'click', 'keydown', 'touchstart', 'mousemove'].forEach(function (ev) {
    window.addEventListener(ev, countInteraction, { passive: true, capture: true });
  });

  // text/plain gövde: CORS ön kontrol (preflight) isteği gerektirmez
  function post(body, useBeacon) {
    var json = JSON.stringify(body);
    if (useBeacon && nav.sendBeacon) {
      try { return nav.sendBeacon(ENDPOINT, new Blob([json], { type: 'text/plain' })); }
      catch (e) { /* fetch'e düş */ }
    }
    if (!window.fetch) return false;
    return fetch(ENDPOINT, {
      method: 'POST', body: json, keepalive: true, credentials: 'omit',
      headers: { 'Content-Type': 'text/plain' }
    });
  }

  // Zayıf mobil bağlantıda istek düşerse iki kez daha dene; yine olmazsa
  // "gönderildi" işaretini kaldır ki sayfa yenilenince tıklama kaybolmasın.
  function sendHit(attempt) {
    var req = post(payload, false);
    if (!req || !req.then) return;
    req.then(function (r) {
      if (r.status >= 500) throw new Error('sunucu');
      return r.ok && r.status !== 204 ? r.json().catch(function () { return null; }) : null;
    }).then(function (d) { if (d && d.h) hitId = d.h; })
      .catch(function () {
        if (attempt < 2) setTimeout(function () { sendHit(attempt + 1); }, attempt ? 4000 : 1200);
        else store(sentKey, '0');
      });
  }
  sendHit(0);

  function sendLeave() {
    if (leaveSent || !hitId) return;
    leaveSent = true;
    post({ t: 'leave', k: SITE_KEY, h: hitId, d: Date.now() - startedAt, i: interactions }, true);
  }
  window.addEventListener('pagehide', sendLeave);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') sendLeave();
  });
})();
