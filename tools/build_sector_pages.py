# -*- coding: utf-8 -*-
"""Sektörel Google reklam sayfalarını üretir.

Çalıştırma (depo kökünden):  python3 tools/build_sector_pages.py

Yaptıkları (tekrar çalıştırılabilir, aynı sonucu verir):
  1. tools/sektor_verisi.py içindeki her sektör için /<slug>/index.html üretir.
  2. /sektorler/ dizin sayfasını üretir.
  3. Ana sayfadaki "Hizmet Verdiğimiz Sektörler" bölümünü işaretler arasında günceller.
  4. Tüm sayfalarda üst menüye ve alt bilgiye "Sektörler" bağlantısını ekler.
  5. Yeni sayfaları sitemap.xml dosyasına ekler.
"""
import datetime, glob, html, json, os, re, sys

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sektor_verisi import SEKTORLER  # noqa: E402

ALAN = "https://www.webportalfaaliyetleri.com"
TEL = "+905451944026"
TEL_GORUNEN = "0545 194 40 26"
BUGUN = datetime.date.today().isoformat()
MENU = '<a href="/sektorler/">Sektörler</a>'
ALT = '<a href="/sektorler/">Sektörel Reklam Çözümleri</a>'
YUZEN = ('<a class="float-instagram" href="https://www.instagram.com/webportalfaaliyetleri/" target="_blank" rel="noopener noreferrer" aria-label="Web Portal Faaliyetleri Instagram">Instagram</a>'
         '<div class="floating-actions" aria-label="Hızlı iletişim"><a class="float-whatsapp" href="https://wa.me/905451944026" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp ile iletişime geç">WhatsApp</a>'
         '<a class="float-call" href="tel:+905451944026" aria-label="Web Portal Faaliyetleri\'ni ara">Hemen Ara</a></div>')


def oku(yol):
    with open(os.path.join(KOK, yol), encoding="utf-8") as f:
        return f.read()


def yaz(yol, icerik):
    tam = os.path.join(KOK, yol)
    os.makedirs(os.path.dirname(tam), exist_ok=True)
    with open(tam, "w", encoding="utf-8") as f:
        f.write(icerik)


def e(metin):
    return html.escape(metin, quote=True)


def duz(metin):
    """HTML etiketlerini atar (yapısal veri için)."""
    return html.unescape(re.sub(r"<[^>]+>", "", metin))


def wa(metin):
    from urllib.parse import quote
    return "https://wa.me/905451944026?text=" + quote(metin)


# ------------------------------------------------------------ ortak parçalar
def menu_ve_alt_bilgi_ekle():
    """Tüm sayfalarda menüye ve alt bilgiye Sektörler bağlantısı ekler."""
    n = 0
    for yol in glob.glob(os.path.join(KOK, "**", "*.html"), recursive=True):
        s = open(yol, encoding="utf-8").read()
        o = s
        if '<a href="/sektorler/">Sektörler</a>' not in s:
            s = s.replace('<a href="/google-ads/">Google Ads</a><a href="/seo/">SEO</a>',
                          '<a href="/google-ads/">Google Ads</a>' + MENU + '<a href="/seo/">SEO</a>', 1)
        if ALT not in s:
            s = s.replace('<a href="/bot-tiklama-onleme/">Bot Tıklama Önleme</a></div><div class="footer-col"><h3>Yasal</h3>',
                          '<a href="/bot-tiklama-onleme/">Bot Tıklama Önleme</a>' + ALT + '</div><div class="footer-col"><h3>Yasal</h3>', 1)
        if s != o:
            open(yol, "w", encoding="utf-8").write(s)
            n += 1
    return n


def kalip_parcalari():
    s = oku("index.html")
    header = re.search(r'(<header class="site-header">.*?</header>)', s, re.S).group(1)
    footer = re.search(r'(<footer class="site-footer">.*?</footer>)', s, re.S).group(1)
    betikler = re.search(r"(<!-- Google tag \(gtag\.js\) -->.*?)</head>", s, re.S).group(1).strip()
    return header, footer, betikler


def kart(sk, kisa=False):
    etiket = '<span class="etiket">Mevzuat kısıtlı</span>' if sk.get("kisitli") else ""
    if sk.get("gorsel"):
        ust = '<img class="kucuk-gorsel" src="/assets/images/%s" alt="%s" loading="lazy" decoding="async" width="1200" height="800">' % (sk["gorsel"], e(sk["gorsel_alt"]))
    else:
        ust = '<span class="ikon" aria-hidden="true">%s</span>' % sk["ikon"]
    return ('<a class="sector-link%s" href="/%s/">%s%s<strong>%s</strong><small>%s</small><em>%s →</em></a>'
            % (" gorselli" if sk.get("gorsel") else "", sk["slug"], ust, etiket, e(sk["ad"]), e(sk["kart"]),
               "Rehberi oku" if sk.get("kisitli") else "Reklam rehberi"))


def kartlar(haric=None, sinif="sector-links"):
    return '<div class="%s">%s</div>' % (sinif, "".join(kart(s) for s in SEKTORLER if s["slug"] != haric))


def bas(title, desc, url, ld, betikler, gorsel=None, gorsel_alt=None):
    return ('<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="theme-color" content="#FFFFFF"><title>%s</title><meta name="description" content="%s">'
            '<meta name="robots" content="index,follow"><link rel="canonical" href="%s">'
            '<meta property="og:type" content="website"><meta property="og:locale" content="tr_TR"><meta property="og:title" content="%s">'
            '<meta property="og:description" content="%s"><meta property="og:url" content="%s">'
            '<meta property="og:site_name" content="Web Portal Faaliyetleri"><meta property="og:image" content="%s">'
            '<meta property="og:image:alt" content="%s"><meta name="twitter:card" content="summary_large_image">%s'
            '<link rel="stylesheet" href="/assets/css/style.css"><link rel="stylesheet" href="/assets/css/sektor.css">%s\n%s</head>'
            % (e(title), e(desc), url, e(title), e(desc), url,
               ALAN + ("/assets/images/" + gorsel if gorsel else "/assets/google-ads-arama-reklamlari.webp"),
               e(gorsel_alt or "Google Ads arama reklamları yönetim ekranı"),
               ('<link rel="preload" as="image" href="/assets/images/%s" type="image/webp">' % gorsel) if gorsel else "",
               "".join('<script type="application/ld+json">%s</script>' % json.dumps(x, ensure_ascii=False) for x in ld), betikler))


SAGLAYICI = {"@type": "ProfessionalService", "@id": ALAN + "/#organization", "name": "Web Portal Faaliyetleri",
             "url": ALAN + "/", "telephone": TEL}


NASIL_CALISIYORUZ = (
    '<div class="work-steps">'
    '<article><b>1</b><h3>Analiz</h3><p>İşletmenizi, bölgenizi ve müşterinizin Google\'da ne aradığını birlikte inceliyoruz. Mevcut hesabınız varsa ücretsiz ön değerlendirme yapıyoruz.</p></article>'
    '<article><b>2</b><h3>Kampanya ve sayfa kurulumu</h3><p>Reklam hesabını, açılış sayfasını ve telefon ile WhatsApp dönüşüm takibini kuruyoruz. Hesap sizin adınıza açılır.</p></article>'
    '<article><b>3</b><h3>Ölçüm ve optimizasyon</h3><p>Her hafta arama terimlerini ve teklifleri gözden geçiriyor, ay sonunda neyin işe yaradığını açık bir raporla paylaşıyoruz.</p></article>'
    '</div>')


def cta_bandi(baslik, metin, wa_link, kisitli=False):
    return ('<aside class="cta-inline"><div><strong>%s</strong><span>%s</span></div><div class="actions">'
            '<a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan yazın</a>'
            '<a class="btn btn-primary" href="tel:%s">%s</a></div></aside>'
            % (e(baslik), e(metin), wa_link, TEL, "Hemen arayın" if kisitli else "Hemen Teklif Al"))


# ------------------------------------------------------------ sektör sayfası
def sektor_sayfasi(sk, header, footer, betikler):
    url = "%s/%s/" % (ALAN, sk["slug"])
    kisitli = sk.get("kisitli", False)
    ek = "nasil" in sk
    sss = list(sk["sss"])
    hata_b = ("%s tanıtımında sık yapılan hatalar ve doğru yaklaşım" if kisitli else "%s reklamında sık yapılan hatalar ve doğru yaklaşım") % sk["kisa"]
    if ek:
        buyuk = sk["ad_kucuk"][0].upper() + sk["ad_kucuk"][1:]
        nasil_b = "Google'a %s reklamı nasıl verilir?" % sk["ad_kucuk"]
        yonetim_b = "%s için Google Ads kampanya yönetimi" % buyuk
        kimler_b = "%s işletmeleri için dijital reklam ve müşteri bulma" % buyuk
        sss.insert(0, (nasil_b, "Beş adımda: " + " ".join("%d) %s: %s" % (i + 1, b, m) for i, (b, m) in enumerate(sk["nasil"]))))
        icindekiler = [("aramalar", "Arama örnekleri"), ("nasil-verilir", "Nasıl verilir?"), ("strateji", "Strateji"), ("hatalar", "Sık hatalar"), ("kampanya-yonetimi", "Kampanya yönetimi"),
                       ("butce", "Bütçe"), ("isletmeler", "İşletmeler için"), ("sss", "Sık sorulanlar")]
    else:
        icindekiler = [("aramalar", "Arama örnekleri"), ("strateji", "Uygun adımlar"), ("hatalar", "Sık hatalar"), ("butce", "Bütçe"), ("sss", "Sık sorulanlar")]
    ld = [
        {"@context": "https://schema.org", "@type": "Service", "name": duz(sk["h1"]),
         "serviceType": ("Mevzuata uygun dijital görünürlük danışmanlığı" if kisitli else "Google Ads reklam yönetimi") + " – " + sk["ad"],
         "provider": SAGLAYICI, "areaServed": {"@type": "Country", "name": "Türkiye"}, "url": url, "description": sk["desc"]},
        {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in sss]},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Ana sayfa", "item": ALAN + "/"},
            {"@type": "ListItem", "position": 2, "name": "Sektörler", "item": ALAN + "/sektorler/"},
            {"@type": "ListItem", "position": 3, "name": sk["ad"], "item": url}]},
    ]
    h1 = e(sk["h1"])
    if ": " in sk["h1"]:
        on, arka = sk["h1"].split(": ", 1)
        h1 = "%s: <em>%s</em>" % (e(on), e(arka))
    wa_link = wa(sk["wa"])
    if sk.get("gorsel"):
        ld[0]["image"] = {"@type": "ImageObject", "url": "%s/assets/images/%s" % (ALAN, sk["gorsel"]), "width": 1200, "height": 800, "caption": sk["gorsel_alt"]}
    p = [bas(sk["title"], sk["desc"], url, ld, betikler, sk.get("gorsel"), sk.get("gorsel_alt")), "<body>", header, '<main class="sector-page">']
    p.append('<nav class="sector-crumbs" aria-label="Sayfa yolu"><a href="/">Ana sayfa</a> / <a href="/sektorler/">Sektörler</a> / %s</nav>' % e(sk["ad"]))
    p.append('<header class="sector-hero%s"><div class="sector-hero-text"><div class="eyebrow">%s</div><h1>%s</h1><p class="sector-lead">%s</p>'
             '<div class="actions"><a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan %s</a>'
             '<a class="btn btn-primary" href="tel:%s">%s</a><a class="btn btn-secondary" href="/iletisim/">Teklif formu</a></div>'
             '<div class="sector-badges">%s</div></div>%s</header>'
             % (" gorselli" if sk.get("gorsel") else "", e(sk["eyebrow"]), h1, sk["lead"], wa_link, "bilgi alın" if kisitli else "teklif alın", TEL,
                "Hemen arayın" if kisitli else "Ücretsiz Teklif Al", "".join("<span>%s</span>" % e(r) for r in sk["rozetler"]),
                ('<figure class="sector-figure"><img src="/assets/images/%s" alt="%s" width="1200" height="800" fetchpriority="high" decoding="async"><figcaption>%s</figcaption></figure>'
                 % (sk["gorsel"], e(sk["gorsel_alt"]), e(sk["gorsel_yazi"]))) if sk.get("gorsel") else ""))
    p.append('<nav class="sector-toc" aria-label="Sayfa içeriği"><span>Bu sayfada:</span>%s</nav>'
             % "".join('<a href="#%s">%s</a>' % (a, e(b)) for a, b in icindekiler))
    if sk.get("uyari"):
        p.append('<aside class="sector-notice" aria-label="Mevzuat uyarısı"><h2>%s</h2><p>%s</p><ul>%s</ul>'
                 '<small>Bu bölüm genel bilgilendirme amaçlıdır, hukuki görüş değildir. Mevzuat değişebilir; güncel metni ve kendi durumunuzu ilgili meslek kuruluşu veya resmî kurumla teyit edin.</small></aside>'
                 % (e(sk["uyari_baslik"]), sk["uyari"], "".join("<li>%s</li>" % e(x) for x in sk["uyari_liste"])))
    p.append('<section class="sector-wrap" id="aramalar"><h2>%s</h2><p>%s</p>'
             '<div class="sector-table-wrap"><table class="sector-table"><thead><tr><th scope="col">Örnek arama</th><th scope="col">Arama niyeti</th><th scope="col">%s</th></tr></thead><tbody>%s</tbody></table></div></section>'
             % (e("%s arayanlar Google'da ne yazıyor?" % sk["kisa"]), e(sk["niyet"]),
                "Uygun yaklaşım" if kisitli else "Reklamda nasıl ele alınır",
                "".join("<tr><td>%s</td><td>%s</td><td>%s</td></tr>" % (e(a), e(b), e(c)) for a, b, c in sk["aramalar"])))
    if ek:
        p.append('<section class="sector-wrap alt" id="nasil-verilir"><h2>%s</h2><p>%s</p><ol class="sector-steps">%s</ol></section>'
                 % (e(nasil_b), e("Google'da %s reklamı verme süreci beş adımda özetlenebilir. Sıra önemlidir: ölçüm kurulmadan yayına alınan reklamın işe yarayıp yaramadığı anlaşılamaz." % sk["ad_kucuk"]),
                    "".join("<li><h3>%s</h3>%s</li>" % (e(b), e(m)) for b, m in sk["nasil"])))
    p.append('<section class="sector-wrap%s" id="strateji"><h2>%%s</h2><div class="sector-grid">%%s</div>%%s</section>' % ("" if ek else " alt")
             % (e(("%s için mevzuata uygun görünürlük adımları" if kisitli else "%s reklamında sektöre özel strateji") % sk["kisa"]),
                "".join('<article class="sector-card"><b>%02d</b><h3>%s</h3><p>%s</p></article>' % (i + 1, e(b), e(m)) for i, (b, m) in enumerate(sk["strateji"])),
                ('<h3 style="margin-top:34px;font-size:20px">Başlangıç için negatif anahtar kelime örnekleri</h3><div class="sector-chips">%s</div>'
                 % "".join("<span>-%s</span>" % e(x) for x in sk["negatif"])) if sk["negatif"] else ""))
    p.append('<section class="sector-wrap" id="hatalar"><h2>%s</h2><p>%s</p><div class="mistakes">%s</div>%s</section>'
             % (e(hata_b), e("Aşağıdaki üç hata bu alanda en sık karşılaştıklarımızdır; her birinin yanında doğru yaklaşım yer alıyor."),
                "".join('<div class="mistake-row"><div class="yanlis"><b>Sık yapılan hata</b><h3>%s</h3></div><div class="dogru"><b>Doğru yaklaşım</b><p>%s</p></div></div>' % (e(h), e(d)) for h, d in sk["hatalar"]),
                cta_bandi("Sitenizi ve profilinizi birlikte gözden geçirelim" if kisitli else "Hesabınızda bu hatalar var mı? Ücretsiz bakalım",
                          "Kısa bir ön görüşmede durumunuzu değerlendirip size uygun yolu söyleyelim.", wa_link, kisitli)))
    if sk.get("galeri"):
        gb, gm, go = sk["galeri"]
        p.append('<section class="sector-wrap" id="gorseller"><h2>%s</h2><p>%s</p><div class="sector-gallery n%d">%s</div></section>'
                 % (e(gb), e(gm), len(go), "".join(
                     '<figure class="sector-figure"><img src="/assets/images/%s" alt="%s" width="%d" height="%d" loading="lazy" decoding="async"><figcaption>%s</figcaption></figure>'
                     % (d, e(al), w, h, e(y)) for d, al, y, w, h in go)))
    if ek:
        p.append('<section class="sector-wrap alt" id="kampanya-yonetimi"><h2>%s</h2><p>%s</p>'
                 '<p>Kampanya tek başına çalışmaz: <a class="text-link" href="/google-ads/">Google Ads yönetimi</a> hizmetimiz, <a class="text-link" href="/harita-reklamlari/">Google Haritalar reklamları</a> ve '
                 '<a class="text-link" href="/blog/google-ads-donusum-takibi-2026/">telefon ve WhatsApp dönüşüm takibi</a> ile birlikte kurulur; şüpheli tıklamalar için <a class="text-link" href="/bot-tiklama-onleme/">bot tıklama önleme</a> devreye alınır. '
                 'Şehrinize özel hedefleme için <a class="text-link" href="/google-ads-sehirleri/">Google Ads şehir rehberlerine</a> bakabilirsiniz.</p>'
                 '<h2 id="odak" style="margin-top:48px">%s</h2><p>%s</p></section>'
                 % (e(yonetim_b), e(sk["yonetim"]), e(sk["odak"][0]), e(sk["odak"][1])))
    p.append('<section class="sector-wrap" id="butce"><h2>%s</h2><p>%s</p><ol class="sector-steps">%s</ol>'
             '<h2 style="margin-top:48px">Ne ölçülür?</h2><p>%s</p>%s</section>'
             % ("Bütçe nereye ayrılır?" if kisitli else "Bütçe mantığı: ne kadar harcamalı?", sk["butce"],
                "".join("<li>%s</li>" % e(x) for x in sk["butce_adim"]), e(sk["olcum"]),
                ('<h2 id="isletmeler" style="margin-top:48px">%s</h2><p>%s</p>' % (e(kimler_b), e(sk["kimler"]))) if ek else ""))
    p.append('<section class="sector-wrap" id="nasil-calisiyoruz"><h2>Nasıl çalışıyoruz?</h2><p>Üç adımlı, şeffaf bir süreç izliyoruz.</p>%s</section>' % NASIL_CALISIYORUZ)
    p.append('<section class="sector-wrap alt" id="sss"><h2>%s</h2><div class="sector-faq">%s</div></section>'
             % (e("%s reklamı hakkında sıkça sorulan sorular" % sk["kisa"]),
                "".join("<details%s><summary><h3>%s</h3></summary><p>%s</p></details>" % (" open" if i == 0 else "", e(q), e(a)) for i, (q, a) in enumerate(sss))))
    ilgili = [s2 for slug in sk["ilgili"] for s2 in SEKTORLER if s2["slug"] == slug]
    diger = [s2 for s2 in SEKTORLER if s2["slug"] != sk["slug"] and s2 not in ilgili]
    p.append('<section class="sector-wrap" id="diger-sektorler"><h2>Diğer sektörel reklam çözümlerimiz</h2><p>Size en yakın dört rehber aşağıda.</p>'
             '<div class="sector-links compact">%s</div><p class="sector-more">Diğer rehberler: %s · <a class="text-link" href="/sektorler/">Tüm sektörler</a></p></section>'
             % ("".join(kart(s2) for s2 in ilgili), " · ".join('<a href="/%s/">%s</a>' % (s2["slug"], e(s2["kisa"])) for s2 in diger)))
    p.append('<section class="sector-cta"><div><h2>%s</h2><p>İşletmenizi ve bölgenizi anlatın; size uygun yolu ücretsiz ön görüşmede birlikte netleştirelim.</p></div>'
             '<div class="actions"><a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan yazın</a><a class="btn btn-secondary" href="tel:%s">%s</a></div></section>'
             % (e(sk["cta"]), wa_link, TEL, TEL_GORUNEN))
    p += ["</main>", footer, YUZEN, "</body></html>\n"]
    return "".join(p)


# ------------------------------------------------------------ dizin sayfası
def dizin_sayfasi(header, footer, betikler):
    url = ALAN + "/sektorler/"
    title = "Sektörel Google Reklam Çözümleri | Mesleğe Göre Google Ads Rehberleri"
    desc = "Çekici, taksi, nakliyat, çilingir, tesisatçı, çiçekçi ve emlak için sektöre özel Google'a reklam verme ve Google Ads kampanya yönetimi rehberleri."
    ld = [{"@context": "https://schema.org", "@type": "CollectionPage", "name": title, "url": url, "description": desc,
           "mainEntity": {"@type": "ItemList", "itemListElement": [
               {"@type": "ListItem", "position": i + 1, "name": s["ad"], "url": "%s/%s/" % (ALAN, s["slug"])} for i, s in enumerate(SEKTORLER)]}},
          {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
              {"@type": "ListItem", "position": 1, "name": "Ana sayfa", "item": ALAN + "/"},
              {"@type": "ListItem", "position": 2, "name": "Sektörler", "item": url}]}]
    serbest = [s for s in SEKTORLER if not s.get("kisitli")]
    kisitli = [s for s in SEKTORLER if s.get("kisitli")]
    return "".join([
        bas(title, desc, url, ld, betikler), "<body>", header, '<main class="sector-page">',
        '<nav class="sector-crumbs" aria-label="Sayfa yolu"><a href="/">Ana sayfa</a> / Sektörler</nav>',
        '<header class="sector-hero"><div class="eyebrow">SEKTÖREL GOOGLE REKLAM ÇÖZÜMLERİ</div><h1>Sektörünüze göre <em>Google\'a reklam verme</em> rehberleri</h1>'
        '<p class="sector-lead">Çekici arayan sürücü ile ev arayan alıcı aynı biçimde arama yapmaz. Her rehber, o sektörün <strong>gerçek arama örneklerini, kampanya kurgusunu ve kurallarını</strong> ayrı ayrı anlatır.</p>'
        '<div class="actions"><a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan teklif alın</a><a class="btn btn-primary" href="tel:%s">Ücretsiz Teklif Al</a></div></header>'
        % (wa("Merhaba, sektörüme özel Google reklamı hakkında bilgi almak istiyorum."), TEL),
        '<section class="sector-wrap"><h2>Google Ads yönetimi sunduğumuz sektörler</h2><p>Bu sektörlerde arama ağı kampanyası kuruyor, dönüşüm takibini yapıyor ve bütçeyi veriyle yönetiyoruz.</p><div class="sector-links">%s</div></section>'
        % "".join(kart(s) for s in serbest),
        '<section class="sector-wrap alt"><h2>Reklamı mevzuatla kısıtlanan meslekler</h2><p>Sağlık meslek mensupları ve avukatlar için ücretli reklam, Türkiye\'deki meslek mevzuatıyla sınırlandırılmıştır. Bu rehberler reklam satmaz; <strong>neyin yasak, neyin serbest olduğunu</strong> ve kuralın içinde kalarak nasıl görünür olunacağını anlatır.</p><div class="sector-links">%s</div></section>'
        % "".join(kart(s) for s in kisitli),
        '<section class="sector-wrap"><h2>Sektörünüz listede yok mu?</h2><p>Yöntem aynıdır: önce müşterinizin ne yazdığına bakılır, sonra kampanya o niyete göre kurulur. <a class="text-link" href="/google-ads/">Google Ads yönetimi</a> sayfamızda genel çalışma biçimimizi, <a class="text-link" href="/google-ads-sehirleri/">şehir rehberlerinde</a> ise yerel hedeflemeyi bulabilirsiniz.</p></section>',
        '<section class="sector-cta"><div><h2>Sektörünüze uygun planı birlikte çıkaralım</h2><p>İşletmenizi ve bölgenizi anlatın; ücretsiz ön görüşmede uygun yolu netleştirelim.</p></div>'
        '<div class="actions"><a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan yazın</a><a class="btn btn-secondary" href="tel:%s">%s</a></div></section>'
        % (wa("Merhaba, sektörüme özel Google reklamı hakkında bilgi almak istiyorum."), TEL, TEL_GORUNEN),
        "</main>", footer, YUZEN, "</body></html>\n"])


# ------------------------------------------------------------ ana sayfa bölümü
BAS_IS, SON_IS = "<!-- WPF-SEKTORLER -->", "<!-- /WPF-SEKTORLER -->"
BAS_NC, SON_NC = "<!-- WPF-NASIL-CALISIYORUZ -->", "<!-- /WPF-NASIL-CALISIYORUZ -->"


def ana_sayfa_bolumu():
    s = oku("index.html")
    bolum = (BAS_IS + '<section class="section" id="sektorler" aria-labelledby="sektorler-baslik"><div class="section-heading"><span>★</span>'
             '<h2 id="sektorler-baslik">Hizmet Verdiğimiz Sektörler</h2></div>'
             '<p style="max-width:780px;font-size:18px;margin-bottom:6px">Her sektörün Google\'daki arama davranışı ve reklam kuralları farklıdır. Sektörünüzü seçin; o alana özel arama örneklerini, kampanya kurgusunu ve dikkat edilmesi gerekenleri okuyun.</p>'
             + kartlar() + '<p style="margin-top:22px"><a class="text-link" href="/sektorler/">Tüm sektörel reklam çözümleri →</a></p></section>' + SON_IS)
    if BAS_IS in s:
        s = re.sub(re.escape(BAS_IS) + ".*?" + re.escape(SON_IS), lambda m: bolum, s, flags=re.S)
    else:
        capa = '<section class="section dark"><div class="split"><div><div class="eyebrow">03 / HİZMETLER</div>'
        assert s.count(capa) == 1, "ana sayfa çapası bulunamadı"
        s = s.replace(capa, bolum + capa)
    nc = (BAS_NC + '<section class="section" id="nasil-calisiyoruz" aria-labelledby="nc-baslik"><div class="section-heading"><span>★</span>'
          '<h2 id="nc-baslik">Nasıl Çalışıyoruz?</h2></div>' + NASIL_CALISIYORUZ
          + cta_bandi("Google reklamlarınız için hemen teklif alın", "İşletmenizi anlatın; ücretsiz ön görüşmede size uygun planı çıkaralım.",
                      wa("Merhaba, Google reklamları için teklif almak istiyorum.")) + '</section>' + SON_NC)
    if BAS_NC in s:
        s = re.sub(re.escape(BAS_NC) + ".*?" + re.escape(SON_NC), lambda m: nc, s, flags=re.S)
    else:
        s = s.replace(SON_IS, SON_IS + nc, 1)
    if "/assets/css/sektor.css" not in s:
        s = re.sub(r'(<link[^>]*href="/?assets/css/style\.css[^"]*"[^>]*>)', r'\1<link rel="stylesheet" href="/assets/css/sektor.css">', s, count=1)
        assert "/assets/css/sektor.css" in s, "ana sayfaya sektor.css eklenemedi"
    yaz("index.html", s)


# ------------------------------------------------------------ site haritası
def site_haritasi(yollar):
    s = oku("sitemap.xml")
    eklenen = 0
    for y in yollar:
        loc = "<loc>%s/%s/</loc>" % (ALAN, y)
        if loc in s:
            continue
        s = s.replace("</urlset>", "  <url>\n    %s\n    <lastmod>%s</lastmod>\n  </url>\n</urlset>" % (loc, BUGUN))
        eklenen += 1
    yaz("sitemap.xml", s)
    return eklenen


def main():
    print("menü/alt bilgi güncellenen sayfa:", menu_ve_alt_bilgi_ekle())
    header, footer, betikler = kalip_parcalari()
    for sk in SEKTORLER:
        yaz(os.path.join(sk["slug"], "index.html"), sektor_sayfasi(sk, header, footer, betikler))
    yaz(os.path.join("sektorler", "index.html"), dizin_sayfasi(header, footer, betikler))
    ana_sayfa_bolumu()
    print("site haritasına eklenen:", site_haritasi(["sektorler"] + [s["slug"] for s in SEKTORLER]))
    print("üretilen sektör sayfası:", len(SEKTORLER))


if __name__ == "__main__":
    main()
