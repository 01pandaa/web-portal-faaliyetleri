# -*- coding: utf-8 -*-
"""Yeni blog yazılarını üretir (depo kökünden: python3 tools/build_blog_posts.py).

Yazı eklemek için YAZILAR listesine kayıt ekleyin. Betik sayfayı üretir, blog
dizinine kart ekler ve sitemap.xml dosyasını günceller; tekrar çalıştırılabilir.
"""
import html, json, os, re, sys
from urllib.parse import quote

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALAN = "https://www.webportalfaaliyetleri.com"
e = lambda t: html.escape(t, quote=True)


def oku(y):
    return open(os.path.join(KOK, y), encoding="utf-8").read()


def yaz(y, s):
    tam = os.path.join(KOK, y)
    os.makedirs(os.path.dirname(tam), exist_ok=True)
    open(tam, "w", encoding="utf-8").write(s)


def tablo(basliklar, satirlar):
    return ('<div class="sector-table-wrap"><table class="sector-table"><thead><tr>%s</tr></thead><tbody>%s</tbody></table></div>'
            % ("".join('<th scope="col">%s</th>' % e(b) for b in basliklar),
               "".join("<tr>%s</tr>" % "".join("<td>%s</td>" % e(h) for h in s) for s in satirlar)))


def adimlar(liste):
    return '<ol class="sector-steps">%s</ol>' % "".join("<li><h3>%s</h3>%s</li>" % (e(b), m) for b, m in liste)


YAZILAR = [
    {
        "slug": "google-reklami-verdim-telefon-gelmiyor",
        "tarih": "2026-12-02", "etiket": "YENİ REHBER / 2 ARALIK 2026",
        "eyebrow": "GOOGLE ADS / SORUN GİDERME",
        "title": "Google Reklamı Verdim Ama Telefon Gelmiyor: 7 Neden ve Çözümü",
        "desc": "Google reklamı veriyorsunuz, tıklama var ama arayan yok mu? Yanlış kelime, konum, açılış sayfası ve ölçüm kaynaklı 7 nedeni ve her birinin çözümünü okuyun.",
        "h1": "Google Reklamı Verdim Ama Telefon Gelmiyor: 7 Neden ve Çözümü",
        "kart": "Tıklama var ama arayan yok mu? En sık görülen yedi nedeni ve her birinin çözümünü sırayla kontrol edin.",
        "gorsel": ("/assets/google-ads-reklam-ziyaret-donusum.webp", "Google reklamından ziyarete ve telefon aramasına uzanan dönüşüm yolu", 2048, 1143),
        "wa": "Merhaba, Google reklamı veriyorum ama telefon gelmiyor. Hesabıma bakabilir misiniz?",
        "govde": lambda: (
            '<p class="lead"><strong>Kısa cevap:</strong> Tıklama alıp telefon alamıyorsanız sorun çoğunlukla reklamın kendisinde değil; reklamın kime gösterildiğinde, tıklayanın vardığı sayfada ya da aramaların ölçülmemesindedir. Aşağıdaki yedi nedeni sırayla kontrol edin.</p>'
            '<h2 id="hizli-kontrol">Önce hangi durumdasınız?</h2><p>Çözüm, sorunun hangi aşamada olduğuna göre değişir. Google Ads panelindeki üç sayıya bakın.</p>'
            + tablo(["Panelde gördüğünüz", "Sorun büyük olasılıkla", "Bakılacak neden"], [
                ("Gösterim yok ya da çok az", "Reklam yayınlanmıyor", "Bütçe, teklif veya onay sorunu"),
                ("Gösterim var, tıklama az", "Reklam metni ya da sıralama", "Neden 1 ve 2"),
                ("Tıklama var, arama yok", "Kitle, sayfa ya da ölçüm", "Neden 3, 4, 5, 6 ve 7"),
            ])
            + '<p>Reklamınız hiç gösterim almıyorsa <a href="/blog/google-ads-reklam-gosterim-sorunlari-2026/">Google Ads reklamları neden gösterim almıyor</a> yazımıza bakın; bu yazı tıklama alıp arama alamayanlar içindir.</p>'
            '<h2 id="nedenler">Telefon gelmemesinin 7 nedeni</h2>'
            + adimlar([
                ("Yanlış aramalarda görünüyorsunuz", "Geniş eşlemeli kelimeler reklamınızı iş ilanı, kurs veya “nasıl yapılır” aramalarında gösterebilir. <strong>Çözüm:</strong> Arama terimleri raporunu açın, alakasız sorguları negatif anahtar kelime olarak ekleyin. Ayrıntısı <a href=\"/blog/google-ads-negatif-anahtar-kelimeler/\">negatif anahtar kelimeler rehberinde</a>."),
                ("Reklam metni müşteriye bir neden vermiyor", "Başlıkta ilçe, hizmetin adı ve müşterinin aradığı ayrıntı (7/24, aynı gün, ücretsiz keşif) yoksa tıklayan kişi kararsız gelir. <strong>Çözüm:</strong> Her hizmet için ayrı reklam grubu kurun ve başlığa o hizmetin adını yazın."),
                ("Hizmet vermediğiniz bölgeden tıklanıyor", "Varsayılan konum ayarı, bölgenize yalnızca ilgi duyan kişileri de kapsar. <strong>Çözüm:</strong> Konum seçeneğini “bu konumda bulunanlar” olarak değiştirin ve gidemediğiniz ilçeleri hariç tutun."),
                ("Telefonun açılmadığı saatte yayın yapıyorsunuz", "Gece gelen tıklama, sabah aranmaz; müşteri o sırada başkasını bulmuştur. <strong>Çözüm:</strong> Reklam zamanlamasını telefonu açtığınız saatlerle sınırlayın."),
                ("Sayfada telefon numarası zor bulunuyor", "Mobil ziyaretçi numarayı ilk ekranda göremezse geri döner. <strong>Çözüm:</strong> Numarayı ve WhatsApp butonunu sayfanın en üstüne, dokununca arayacak biçimde koyun; reklama arama öğesi ekleyin."),
                ("Sayfa yavaş açılıyor ya da reklamla uyuşmuyor", "“Su kaçağı tespiti” reklamına tıklayıp genel bir ana sayfaya düşen kişi aradığını bulamaz. <strong>Çözüm:</strong> Her reklam grubunu, o hizmeti anlatan sayfa bölümüne yönlendirin ve mobil açılış hızını kontrol edin."),
                ("Aramalar geliyor ama ölçülmüyor", "Dönüşüm takibi kurulmamışsa gelen aramaları reklamla ilişkilendiremezsiniz ve reklam işe yaramıyor sanırsınız. <strong>Çözüm:</strong> Telefon tıklaması, arama öğesi ve WhatsApp tıklaması için dönüşüm tanımlayın. Kurulum adımları <a href=\"/blog/google-ads-donusum-takibi-2026/\">dönüşüm takibi rehberinde</a>."),
            ])
            + '<h2 id="sahte-tiklama">Tıklamalar gerçek müşteriden mi geliyor?</h2><p>Tıklamalar aniden arttıysa ve hiçbiri aramaya dönmüyorsa, şüpheli tıklama ihtimalini de değerlendirin. Bu her zaman saldırı anlamına gelmez; çoğu zaman yukarıdaki ayar sorunlarından biridir. Aradaki farkı <a href="/blog/google-ads-tiklama-saldirisi/">Google Ads tıklama saldırısı belirtileri</a> yazımızda anlattık.</p>'
            '<h2 id="ne-zaman">Ne kadar beklemeli?</h2><p>Yeni bir kampanyada ilk birkaç gün veri toplama dönemidir; tek bir günün sonucuna bakarak karar vermeyin. Ancak iki hafta boyunca düzenli tıklama alıp hiç arama almadıysanız beklemek çözüm değildir: yukarıdaki yedi maddeyi kontrol etmenin zamanı gelmiştir. Sektörünüze özel ayarlar için <a href="/sektorler/">sektörel reklam rehberlerine</a> bakabilirsiniz.</p>'),
        "sss": [
            ("Google reklamına tıklanıyor ama neden kimse aramıyor?", "En sık nedenler; reklamın alakasız aramalarda görünmesi, hizmet verilmeyen bölgelerden tıklanması, sayfada telefon numarasının zor bulunması ve dönüşüm takibinin kurulmamış olmasıdır. Arama terimleri raporu ve konum ayarı ilk bakılacak yerlerdir."),
            ("Reklam kaç günde telefon getirmeye başlar?", "Onaylanan bir arama reklamı aynı gün arama getirebilir. Yine de ilk günler veri toplama dönemidir; iki hafta düzenli tıklamaya rağmen hiç arama yoksa ayarların gözden geçirilmesi gerekir."),
            ("Bütçeyi artırırsam telefon gelir mi?", "Sorun kitle, sayfa veya ölçümdeyse bütçeyi artırmak yalnızca aynı sorunu daha pahalı hale getirir. Önce tıklamaların aramaya dönmesini sağlayın, bütçeyi sonra artırın."),
            ("Hesabıma ücretsiz bakabilir misiniz?", "Evet. Kısa bir ön görüşmede arama terimlerini, konum ayarını ve dönüşüm takibini birlikte inceleyip sorunun nerede olduğunu söylüyoruz."),
        ],
    },
    {
        "slug": "google-isletme-profili-yorum-artirma",
        "tarih": "2026-12-02", "etiket": "YENİ REHBER / 2 ARALIK 2026",
        "eyebrow": "GOOGLE İŞLETME PROFİLİ / YEREL GÖRÜNÜRLÜK",
        "title": "Google Yorumları Nasıl Artırılır? İşletme Profili için 6 Dürüst Yol",
        "desc": "Google İşletme Profili yorumları nasıl artırılır? Yorum bağlantısı, doğru zamanlama, yanıt verme ve Google kurallarına uygun 6 yöntem; yapılmaması gerekenler.",
        "h1": "Google Yorumları Nasıl Artırılır? İşletme Profili için 6 Dürüst Yol",
        "kart": "Yorum bağlantısı, doğru zamanlama ve yanıt verme: Google kurallarına uygun altı yöntem ve kaçınılması gerekenler.",
        "gorsel": ("/assets/yerel-seo-google-haritalar.webp", "Google İşletme Profili yorumları ve Google Haritalar'da yerel görünürlük", 2048, 1143),
        "wa": "Merhaba, Google İşletme Profilim ve yorumlarım hakkında bilgi almak istiyorum.",
        "govde": lambda: (
            '<p class="lead"><strong>Kısa cevap:</strong> Yorum sayısını artırmanın güvenli yolu, memnun müşteriden doğru anda ve kolay bir bağlantıyla yorum istemektir. Satın alınan ya da karşılığında indirim verilen yorumlar Google kurallarına aykırıdır ve profilinize zarar verir.</p>'
            '<h2 id="neden">Yorumlar neden önemli?</h2><p>Haritada üç işletme yan yana göründüğünde çoğu kişi önce puana ve yorum sayısına bakar. Google da yerel sıralamada işletmenin bilinirliğini değerlendirirken yorum sayısını ve puanı hesaba kattığını belirtir. Yani yorumlar hem tıklama kararını hem görünürlüğü etkiler.</p>'
            '<h2 id="yollar">Yorum sayısını artırmanın 6 yolu</h2>'
            + adimlar([
                ("Yorum bağlantınızı alın", "Google İşletme Profilinizi açın ve yorum isteme seçeneğinden size özel kısa bağlantıyı kopyalayın. Müşteri bu bağlantıya dokunduğunda doğrudan yorum ekranı açılır."),
                ("Doğru anda isteyin", "En iyi an, işin bittiği ve müşterinin memnuniyetini dile getirdiği andır: araç teslim edildiğinde, tamir bittiğinde, sipariş ulaştığında. Günler sonra gelen istek çoğunlukla karşılıksız kalır."),
                ("WhatsApp'tan tek mesajla gönderin", "Kısa bir teşekkür ve bağlantı yeterlidir. Mesajı uzatmayın, ne yazacağını söylemeyin; müşteri kendi cümlesiyle yazsın."),
                ("Karekod kullanın", "Yorum bağlantısını karekoda çevirip kasaya, kartvizite ya da faturaya ekleyin. İş yerine gelen müşteri telefonuyla okutup yorum yazabilir."),
                ("Her yoruma yanıt verin", "Teşekkür eden kısa bir yanıt, yorum yazan kişiye değer verildiğini ve profilin güncel olduğunu gösterir. Olumsuz yoruma da sakin ve çözüm odaklı yanıt verin; tartışmaya girmeyin."),
                ("Bunu bir alışkanlığa çevirin", "Haftada birkaç yorum isteği, yılda bir yapılan toplu kampanyadan daha sağlıklıdır. Yorumların zamana yayılması hem doğal görünür hem de profilinizi güncel tutar."),
            ])
            + '<h2 id="yasaklar">Yapılmaması gerekenler</h2><p>Google\'ın yorum kuralları açıktır; ihlal edilen yorumlar silinebilir ve profil kısıtlanabilir.</p>'
            + tablo(["Yapmayın", "Neden", "Bunun yerine"], [
                ("Yorum satın almak", "Sahte etkileşim sayılır; yorumlar toplu silinebilir", "Gerçek müşteriden isteyin"),
                ("Yorum karşılığı indirim ya da hediye vermek", "Teşvikli yorum kurallara aykırıdır", "Karşılıksız, yalnızca rica edin"),
                ("Yalnızca memnun müşteriden istemek, memnun olmayanı engellemek", "Seçici yorum toplama yasaktır", "Herkesten aynı biçimde isteyin"),
                ("Kendi işletmenize ya da rakibinize yorum yazmak", "Çıkar çatışması sayılır", "Yorumu yalnızca müşteri yazsın"),
            ])
            + '<h2 id="olumsuz">Olumsuz yorum gelirse</h2><p>Tek bir olumsuz yorum profilinizi bozmaz; yanıtsız kalması bozar. Kısa, kişisel olmayan ve çözüm öneren bir yanıt yazın. Yorum gerçek bir müşteriye ait değilse ya da hakaret içeriyorsa profil üzerinden Google\'a bildirebilirsiniz; kaldırılıp kaldırılmayacağına Google karar verir.</p>'
            '<h2 id="meslekler">Sağlık meslekleri ve avukatlar için not</h2><p>Bazı mesleklerde yorumların tanıtım amacıyla kullanılması mevzuatla sınırlandırılmıştır. Sağlık meslek mensupları ve avukatlar, müşteriden yorum istemeden ya da yorumları paylaşmadan önce kendi meslek kurallarına bakmalıdır. Ayrıntılar <a href="/google-dis-klinigi-reklami-verme/">diş kliniği</a>, <a href="/google-diyetisyen-reklami-verme/">diyetisyen</a> ve <a href="/google-avukat-reklami-verme/">avukat</a> rehberlerimizde.</p>'
            '<h2 id="reklam">Yorumlar ve reklam birlikte çalışır</h2><p>Güçlü bir profil, <a href="/harita-reklamlari/">Google Haritalar reklamlarının</a> ve arama reklamlarının da daha iyi sonuç vermesini sağlar: reklama tıklayan kişi çoğu zaman işletme adını ayrıca aratıp yorumlara bakar. Yerel görünürlüğün diğer parçaları için <a href="/blog/yerel-seo-google-reklam-ajansi/">yerel SEO rehberimizi</a> okuyabilirsiniz.</p>'),
        "sss": [
            ("Google yorumları nasıl artırılır?", "Google İşletme Profilinizden yorum bağlantınızı alın, işi bitirdiğiniz anda müşteriye WhatsApp ile gönderin ve gelen her yoruma yanıt verin. Düzenli ve karşılıksız istek, en güvenli yöntemdir."),
            ("Yorum karşılığında indirim verebilir miyim?", "Hayır. Google, yorum karşılığında indirim, hediye ya da ödeme sunulmasını yasaklar. Bu tür yorumlar silinebilir ve profiliniz kısıtlanabilir."),
            ("Olumsuz bir yorumu sildirebilir miyim?", "Yalnızca Google kurallarını ihlal eden yorumları (hakaret, sahte yorum, alakasız içerik) bildirebilirsiniz. Gerçek bir müşterinin olumsuz deneyimi kaldırılmaz; en iyi yaklaşım sakin ve çözüm odaklı yanıt vermektir."),
            ("Kaç yorum yeterli?", "Sabit bir sayı yoktur. Önemli olan bölgenizdeki rakiplerle benzer düzeyde olmak ve yorumların güncel kalmasıdır; eski tarihli çok yorum yerine düzenli gelen yorumlar daha değerlidir."),
        ],
    },
]


def main():
    idx = oku("index.html")
    header = re.search(r'(<header class="site-header">.*?</header>)', idx, re.S).group(1)
    footer = re.search(r'(<footer class="site-footer">.*?</footer>)', idx, re.S).group(1)
    betik = re.search(r"(<!-- Google tag \(gtag\.js\) -->.*?)</head>", idx, re.S).group(1).strip()
    yuzen = re.search(r'(<a class="float-instagram".*?</div>)\s*(?:<script|</body>)', idx, re.S).group(1)
    sm = oku("sitemap.xml")
    blog = oku("blog/index.html")
    for y in YAZILAR:
        url = "%s/blog/%s/" % (ALAN, y["slug"])
        g, galt, gw, gh = y["gorsel"]
        ld = [
            {"@context": "https://schema.org", "@type": "Article", "headline": y["title"], "description": y["desc"], "image": ALAN + g,
             "author": {"@type": "Organization", "name": "Web Portal Faaliyetleri", "url": ALAN + "/hakkimizda/"},
             "publisher": {"@type": "Organization", "name": "Web Portal Faaliyetleri", "logo": {"@type": "ImageObject", "url": ALAN + "/assets/webportal-logo.png"}},
             "datePublished": y["tarih"], "dateModified": y["tarih"], "mainEntityOfPage": {"@type": "WebPage", "@id": url}},
            {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
                {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in y["sss"]]},
            {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Ana sayfa", "item": ALAN + "/"},
                {"@type": "ListItem", "position": 2, "name": "Blog", "item": ALAN + "/blog/"},
                {"@type": "ListItem", "position": 3, "name": y["h1"], "item": url}]},
        ]
        wa = "https://wa.me/905451944026?text=" + quote(y["wa"])
        sayfa = "".join([
            '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#FFFFFF">',
            '<title>%s</title><meta name="description" content="%s"><meta name="robots" content="index,follow"><link rel="canonical" href="%s">' % (e(y["title"]), e(y["desc"]), url),
            '<meta property="og:type" content="article"><meta property="og:locale" content="tr_TR"><meta property="og:site_name" content="Web Portal Faaliyetleri"><meta property="og:title" content="%s"><meta property="og:description" content="%s"><meta property="og:url" content="%s"><meta property="og:image" content="%s"><meta name="twitter:card" content="summary_large_image">'
            % (e(y["title"]), e(y["desc"]), url, ALAN + g),
            '<link rel="stylesheet" href="/assets/css/style.css"><link rel="stylesheet" href="/assets/css/sektor.css">',
            "".join('<script type="application/ld+json">%s</script>' % json.dumps(x, ensure_ascii=False) for x in ld), "\n", betik, "</head><body>", header,
            '<main><nav class="sector-crumbs" aria-label="Sayfa yolu"><a href="/">Ana sayfa</a> / <a href="/blog/">Blog</a> / %s</nav>' % e(y["h1"]),
            '<article class="section legal-page" style="max-width:980px"><div class="eyebrow">%s</div><h1>%s</h1>' % (e(y["eyebrow"]), e(y["h1"])),
            y["govde"](),
            '<figure class="sector-figure" style="margin:36px 0"><img src="%s" alt="%s" width="%d" height="%d" loading="lazy" decoding="async" style="aspect-ratio:auto"></figure>' % (g, e(galt), gw, gh),
            '<aside class="cta-inline"><div><strong>Hesabınıza ücretsiz bakalım</strong><span>Kısa bir ön görüşmede durumunuzu inceleyip size uygun adımı söyleyelim.</span></div><div class="actions"><a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan yazın</a><a class="btn btn-primary" href="tel:+905451944026">Hemen arayın</a></div></aside>' % wa,
            '<h2 id="sss">Sıkça sorulan sorular</h2><div class="sector-faq">%s</div>' % "".join(
                "<details%s><summary><h3>%s</h3></summary><p>%s</p></details>" % (" open" if i == 0 else "", e(q), e(a)) for i, (q, a) in enumerate(y["sss"])),
            '<p style="margin-top:28px"><a href="/blog/">← Tüm blog yazıları</a></p></article></main>', footer, yuzen, "</body></html>\n"])
        yaz("blog/%s/index.html" % y["slug"], sayfa)
        loc = "<loc>%s</loc>" % url
        if loc not in sm:
            sm = sm.replace("</urlset>", "  <url>\n    %s\n    <lastmod>%s</lastmod>\n  </url>\n</urlset>" % (loc, y["tarih"]))
        if "/blog/%s/" % y["slug"] not in blog:
            kart = '<a class="card featured" href="/blog/%s/"><small>%s</small><h3>%s</h3><p>%s</p></a>' % (y["slug"], e(y["etiket"]), e(y["h1"]), e(y["kart"]))
            capa = '<h2>Google Ads ve reklam yönetimi</h2></div><div class="cards">'
            assert blog.count(capa) == 1, "blog dizini çapası bulunamadı"
            blog = blog.replace(capa, capa + kart)
        print("üretildi:", y["slug"])
    yaz("sitemap.xml", sm)
    yaz("blog/index.html", blog)


if __name__ == "__main__":
    main()
