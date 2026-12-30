# -*- coding: utf-8 -*-
"""Yeni blog yazılarını üretir (depo kökünden: python3 tools/build_blog_posts.py).

Yazı eklemek için _makale/yazilar/ altına YAZI sözlüğü içeren bir dosya koyun
(kurallar: _makale/REHBER.md). Betik sayfayı üretir, blog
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


AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]


def tarih_yaz(iso):
    y, a, g = iso.split("-")
    return "%d %s %s" % (int(g), AYLAR[int(a) - 1], y)


def kutu(baslik, metin, tur="ornek"):
    return '<div class="post-box %s"><b>%s</b><p>%s</p></div>' % (tur, e(baslik), metin)


def tablo(basliklar, satirlar):
    return ('<div class="sector-table-wrap"><table class="sector-table"><thead><tr>%s</tr></thead><tbody>%s</tbody></table></div>'
            % ("".join('<th scope="col">%s</th>' % e(b) for b in basliklar),
               "".join("<tr>%s</tr>" % "".join("<td>%s</td>" % e(h) for h in s) for s in satirlar)))


def adimlar(liste):
    return '<ol class="sector-steps">%s</ol>' % "".join("<li><h3>%s</h3>%s</li>" % (e(b), m) for b, m in liste)


YAZILAR = [
    {
        "slug": "google-haritalarda-ust-siralara-cikma",
        "tarih": "2026-12-21", "etiket": "YENİ YAZI / 21 ARALIK 2026",
        "eyebrow": "YEREL SEO / GOOGLE HARİTALAR",
        "title": "Google Haritalarda Üst Sıralara Çıkma: Yerel SEO Rehberi",
        "desc": "Google Haritalarda üst sıralara çıkmak için neye bakılır? Sıralamayı belirleyen üç ölçüt, profillerde en sık gördüğümüz beş eksik ve profili kapattıran hatalar.",
        "h1": "Google Haritalarda Üst Sıralara Çıkma: Yerel SEO ile Müşteri Kazanmak",
        "kart": "Haritada dördüncü sıradaysanız çoğu müşteri için yoksunuz. Sıralamayı ne belirler, profillerde en sık ne eksik kalıyor?",
        "gorsel": ("/assets/yerel-seo-google-haritalar.webp", "Google Haritalarda üst sıralarda görünen yerel işletme ve İşletme Profili", 2048, 1143),
        "wa": "Merhaba, işletmemin Google Haritalar görünürlüğü hakkında görüşmek istiyorum.",
        "ozet": [
            "Haritada sırayı üç şey belirler: <strong>alaka, mesafe, bilinirlik</strong>.",
            "Google'a para verip haritada sıra alınmaz; bunu Google kendisi söylüyor.",
            "Mesafeyi değiştiremezsiniz, ama diğer ikisi sizin elinizde.",
            "İşletme adına kelime doldurmak profili yükseltmez, <strong>kapattırır</strong>.",
        ],
        "govde": lambda: (
            '<p class="lead">Arabası yolda kalan adam telefonu çıkarır, “çekici” yazar. Karşısına web siteleri değil, bir harita ve altında üç işletme çıkar. Birini arar, iş biter. Dördüncü sıradaki çekiciyi görmek için parmağını bile kaydırmaz. Yerel işlerde Google Haritalar bu yüzden çoğu zaman web sitesinden önce gelir ve sırayla ilgili sorular hep aynıdır: neden rakibim üstte, ben neden altta?</p>'
            '<h2 id="olcut">Google haritada sırayı neye göre veriyor?</h2>'
            '<p>Bu konuda tahmin yürütmeye gerek yok, Google ölçütleri kendi yardım sayfasında yazıyor. Üç tane:</p>'
            + tablo(["Ölçüt", "Ne demek", "Elinizde mi?"], [
                ("Alaka", "Profiliniz aranan şeyle ne kadar örtüşüyor. Kategori, hizmetler ve açıklama burada konuşur.", "Evet"),
                ("Mesafe", "Arayan kişi size ne kadar yakın. Konum paylaşmamışsa Google bildiği kadarıyla tahmin eder.", "Hayır"),
                ("Bilinirlik", "İşletme ne kadar tanınıyor. Yorum sayısı, puan ve başka sitelerden gelen bağlantılar sayılır.", "Evet, ama zamanla"),
            ])
            + '<p>Aynı sayfada bir cümle daha var ve bize en çok sorulan sorunun cevabı o: Google\'da daha iyi yerel sıralama talep etmenin ya da bunun için ödeme yapmanın bir yolu yoktur. Size “parasını verin, haritada birinci yapalım” diyen biri varsa, satın aldığınız şey sıralama değildir.</p>'
            '<p>Mesafe konusunda da dürüst olalım. Dükkânınız Seyhan\'daysa, Çukurova\'nın öbür ucundan arama yapan kişiye oradaki rakibiniz sizden önce çıkabilir ve bunu hiçbir çalışma tamamen değiştirmez. Kimse her aramada birinciliği garanti edemez. Yapılabilecek olan, kendi bölgenizde hak ettiğiniz yere gelmektir.</p>'
            '<h2 id="eksikler">Profillerde en sık gördüğümüz beş eksik</h2>'
            '<p>Bir işletmenin profiline baktığımızda eksikler genelde aynı yerlerden çıkıyor. Hiçbiri teknik bilgi istemez, hepsi ihmalden kalır.</p>'
            '<h3>1. Kategori ya yanlış ya çok genel</h3>'
            '<p>Oto çekici işi yapan bir işletmenin ana kategorisi “oto tamirci” ise Google onu tamirci arayanlara gösterir. Ana kategori işinizin tam adı olmalı; yan işler hizmetler bölümüne yazılır. Profilde en çok ağırlık taşıyan tek satır budur ve çoğu kişi açılışta seçip bir daha bakmaz.</p>'
            '<h3>2. Bilgiler yarım</h3>'
            '<p>Çalışma saati yok, hizmet bölgesi boş, bayramda açık mı kapalı mı belli değil. Google eksiksiz ve doğru bilgi giren işletmelerin yerel sonuçlarda görünme ihtimalinin arttığını söylüyor. Müşteri tarafı daha basit: saat yazmıyorsa kapalı sanar, bir alttakini arar.</p>'
            '<h3>3. Fotoğraf yok ya da internetten alınmış</h3>'
            '<p>Stok fotoğraf herkeste aynıdır ve müşteri bunu fark eder. Kendi aracınız, kendi dükkânınız, bitirdiğiniz iş: telefonla çekilmiş gerçek bir fotoğraf, hazır bir görselden daha çok güven verir. Google fotoğrafın sıralamayı yükselttiğini söylemiyor; biz de söylemiyoruz. Ama aramayı yapan kişinin sizi mi rakibinizi mi arayacağına fotoğraf karar verdiriyor.</p>'
            '<h3>4. Yorumlara cevap verilmiyor</h3>'
            '<p>Yorum sayısı ve puan bilinirliğin bir parçası. Cevap vermek ise yeni gelen müşteriye “bu işletmenin başında biri var” dedirtir. Olumsuz yoruma verilen sakin bir cevap, beş yıldızlı on yorumdan daha ikna edici olabilir. Yorum konusunu ayrıca yazdık: <a href="/blog/google-isletme-profili-yorum-artirma/">Google yorumları nasıl artırılır?</a></p>'
            '<h3>5. Ad, adres ve telefon her yerde farklı</h3>'
            '<p>Profilde bir numara, sitede başka numara, Instagram\'da eski adres. Google aynı işletme olduğundan emin olamaz, müşteri de olamaz. Numara değiştirdiyseniz bir akşam oturup hepsini tek tek düzeltin.</p>'
            '<h2 id="yapmayin">Profili yükseltmeyen, kapattıran üç şey</h2>'
            '<p>Rakibin önüne geçmek için başvurulan kestirme yollar var. Kısa süre işe yarıyor gibi görünür, sonra profil askıya alınır ve yorumlarla birlikte gider.</p>'
            + kutu("Kaçınılması gereken hata", "İşletme adına kelime doldurmak: “Yılmaz Oto Çekici 7/24 En Ucuz Adana Yol Yardım” gibi. Google'ın yönergesi adın, tabeladaki gerçek ad olmasını ister. Rakibiniz şikâyet ettiği gün profil askıya alınabilir.", "uyari")
            + '<p>Diğer ikisi de aynı kapıya çıkar: olmayan bir adreste profil açmak ve yorum satın almak. İlki doğrulamada ya da bir şikâyette düşer. İkincisi hem Google\'ın kurallarına aykırıdır hem de gerçek müşteri sahte yorumu çoğu zaman anlar.</p>'
            '<h2 id="sure">Ne kadar sürede sonuç alınır?</h2>'
            '<p>Bir gecede olmaz. Kategoriyi düzeltmek ve bilgileri tamamlamak bir günlük iştir, etkisi de görece çabuk görünür. Bilinirlik tarafı ise birikerek gelir: yorumlar tek tek toplanır, başka sitelerde adınız zamanla geçer. Bir ayda otuz yorum toplayıp sonra bırakan işletme yerine, her hafta bir iki yorum alan işletme uzun vadede öne geçer.</p>'
            '<h2 id="reklam">Harita ve Google Ads birbirinin yerine geçmez</h2>'
            '<p>İkisi sık karıştırılıyor. Reklam verdiğiniz için haritadaki ücretsiz sıranız yükselmez; harita sıranız iyi diye de reklamınız ucuzlamaz. Ayrı işlerdir, ama aynı müşteriye çalışırlar.</p>'
            '<p>Reklam ilk günden görünürlük sağlar, harita çalışması zamanla oturur. Reklamı gören kişi çoğu zaman adınızı bir kez daha aratıp yorumlara bakar; profil boşsa reklam parası orada kaybolur. Biz bu yüzden <a href="/google-ads/">Google Ads yönetimi</a> yaparken profile de bakıyoruz. Yerel görünürlüğün genel çerçevesi için <a href="/blog/yerel-seo-google-reklam-ajansi/">yerel SEO nedir</a> yazımıza, mesleğinize özel anlatım için <a href="/sektorler/">sektörel rehberlere</a> göz atabilirsiniz.</p>'
            '<p>Profilinize birlikte bakmamızı isterseniz <a href="/iletisim/">ücretsiz ön görüşme</a> için yazın; neyin eksik olduğunu ilk görüşmede söyleriz.</p>'),
        "sss": [
            ("Google Haritalarda üst sıraya çıkmak için para ödenir mi?", "Hayır. Google'ın kendi açıklamasına göre daha iyi yerel sıralama talep etmenin ya da bunun için ödeme yapmanın bir yolu yoktur. Ücretli olan Google Ads reklamlarıdır ve reklam vermek haritadaki ücretsiz sıralamayı değiştirmez."),
            ("Google Haritalar sıralamasını ne belirler?", "Üç ölçüt: profilin aramayla ne kadar örtüştüğü (alaka), arayan kişiye uzaklık (mesafe) ve işletmenin tanınırlığı (bilinirlik). Bilinirlikte yorum sayısı, puan ve başka sitelerden gelen bağlantılar rol oynar."),
            ("İşletme adına anahtar kelime eklemek sıralamayı yükseltir mi?", "Kısa süre işe yarıyor gibi görünebilir ama Google'ın yönergelerine aykırıdır. İşletme adı gerçek dünyadaki adla aynı olmalıdır; aksi durumda profil askıya alınabilir."),
            ("Haritada üst sıralara çıkmak ne kadar sürer?", "Kesin bir süre verilemez. Kategori ve bilgi düzeltmeleri görece çabuk etki eder; yorumlar ve tanınırlık ise zamanla birikir. Hiç kimse belirli bir sıra ya da tarih garanti edemez."),
        ],
        "kaynaklar": [
            ("Google'da yerel sıralamanızı iyileştirme", "https://support.google.com/business/answer/7091?hl=tr"),
            ("İşletmenizi Google'da temsil etmeye ilişkin yönergeler", "https://support.google.com/business/answer/3038177?hl=tr"),
            ("İşletmenizi Google'da doğrulama", "https://support.google.com/business/answer/7107242?hl=tr"),
        ],
    },
    {
        "slug": "ankara-cicekci-reklami-verme",
        "tarih": "2026-12-18", "etiket": "YENİ YAZI / 18 ARALIK 2026",
        "eyebrow": "ANKARA / ÇİÇEKÇİ REKLAMI",
        "title": "Ankara'da Çiçekçi Reklamı Verme: Google'dan Sipariş Almak",
        "desc": "Ankara'da çiçekçi reklamı verme rehberi: siparişi şehir dışından veren müşteri, ilçe ilçe teslimat, çelenk ve kurumsal sipariş, özel gün bütçesi.",
        "h1": "Ankara'da Çiçekçi Reklamı Verme: Google'da Sipariş Nasıl Gelir?",
        "kart": "Ankara'da çiçeği sipariş eden kişi çoğu zaman Ankara'da değildir. Başkentte çiçekçi reklamını farklı kılan beş şey.",
        "gorsel": ("/assets/images/cicekci-reklami.webp", "Çiçekçi reklamı verme: Google'dan gelen sipariş için hazırlanan lilyumlu mevsim buketi", 1200, 800),
        "wa": "Merhaba, Ankara'daki çiçekçi dükkânım için Google reklamı vermek istiyorum.",
        "ozet": [
            "Ankara'ya çiçek gönderen kişi <strong>çoğu zaman başka şehirdedir</strong>.",
            "Müşteri “Ankara çiçekçi” diye değil, <em>ilçe adıyla</em> arar.",
            "Başkentte buketin yanında çelenk ve kurumsal sipariş ayrı bir iştir.",
            "Çiçekçide bütçe aylık değil, <strong>takvime göre</strong> planlanır.",
        ],
        "govde": lambda: (
            '<p class="lead">Çiçekçi reklamı diğer esnaf reklamlarına benzemez, Ankara\'da hiç benzemez. Tesisatçıyı evin sahibi arar; çiçeği ise çoğu zaman alıcının tanımadığı biri, başka bir şehirden sipariş eder. Ankara\'da çiçekçi reklamı verme işine bu farkla başlamak gerekir, yoksa bütçe yanlış kişiye harcanır.</p>'
            '<h2 id="gonderen">1. Siparişi veren kişi Ankara\'da olmayabilir</h2>'
            '<p>Ankara memur, öğrenci ve asker şehridir. Ailesi İzmir\'de olan bir öğrenci, annesi Ankara\'da yaşayan bir İstanbullu, tayinle gelmiş bir memurun memleketteki yakınları: hepsi Google\'a “Ankara\'ya çiçek gönder” yazar ve hiçbiri Ankara\'da değildir.</p>'
            '<p>Çoğu yerel işte reklamı yalnızca şehirde bulunanlara göstermek doğru karardır. Çiçekçide bu karar siparişlerin önemli bir kısmını kapının dışında bırakır. Google\'ın konum ayarları, bir bölgede bulunanlarla o bölgeyi arayanları ayrı ayrı ele almaya izin verir; çiçekçi için hangisinin seçileceği kampanyanın en kritik kararıdır.</p>'
            '<h2 id="ilce">2. Ankara tek bir teslimat bölgesi değildir</h2>'
            '<p>Çankaya\'daki bir dükkân için Sincan\'a ya da Pursaklar\'a aynı gün teslimat, yolda geçen saatler demektir. Müşteri de bunu bilir; bu yüzden “Ankara çiçekçi” yerine “Keçiören çiçekçi”, “Etimesgut çiçek siparişi”, “Çayyolu çiçekçi” diye arar.</p>'
            '<p>İlçe adıyla arayan kişi, genel arama yapandan daha kararlıdır: nereye gönderileceğini bilir, bugün sipariş verecektir. Küçük bir dükkânın ülke çapındaki büyük sipariş siteleriyle “çiçek siparişi” kelimesinde yarışması pahalıdır. Kendi ilçesinde ve komşu ilçelerde görünmesi ise hem daha ucuz hem daha kazançlıdır.</p>'
            + kutu("Kaçınılması gereken hata", "Teslimat yapamadığınız ilçelerden sipariş almak. Geç giden bir doğum günü buketi, verilmemiş reklamdan daha pahalıya patlar: para iadesi, kötü yorum ve bir daha gelmeyen müşteri.", "uyari")
            + '<h2 id="celenk">3. Başkentte çelenk ayrı bir iştir</h2>'
            '<p>Ankara\'yı diğer şehirlerden ayıran bir sipariş türü var: tören, açılış ve cenaze çelenkleri. Kurumların ve derneklerin resmî törenler için verdiği çelenk siparişleri, şehir hastanelerine gönderilen geçmiş olsun çiçekleri, üniversitelerin mezuniyet dönemleri bu şehirde düzenli bir talep oluşturur.</p>'
            '<p>Çelenk arayan kişi ile sevgilisine gül arayan kişi aynı müşteri değildir. Biri fatura ister, saat verir, aynı gün teslim bekler; diğeri fotoğrafa bakar, fiyat karşılaştırır. İkisine aynı reklamı ve aynı sayfayı göstermek, ikisini de kaybetmenin en kısa yoludur.</p>'
            '<h2 id="takvim">4. Bütçe aylık değil, takvime göre konuşulur</h2>'
            '<p>Çiçekçinin yılı on iki eşit aydan oluşmaz. 14 Şubat, 8 Mart, Anneler Günü, Öğretmenler Günü ve yılbaşı haftalarında arama sayısı birkaç katına çıkar; tıklama fiyatları da onunla birlikte yükselir, çünkü herkes aynı günlerde reklam verir.</p>'
            '<p>İki yanlış sık yapılır. Birincisi, reklamı yalnızca özel günden bir gün önce açmak: o gün rekabet en pahalı hâlindedir ve reklamın oturmasına zaman kalmaz. İkincisi, özel günde normal günün bütçesiyle kalmak: para öğlene kadar biter, siparişlerin en yoğun geldiği akşam saatlerinde reklam görünmez. Neden erken başlamak gerektiğini <a href="/blog/google-ads-ne-zaman-sonuc-verir/">Google Ads ne zaman sonuç verir</a> yazısında anlattık.</p>'
            '<h2 id="fotograf">5. Müşteri reklama değil, bukete bakar</h2>'
            '<p>Çiçek gözle alınır. Reklam müşteriyi sayfaya getirir; siparişi verdiren ise fotoğraf, fiyatın açıkça yazması ve “bugün teslim edilir mi?” sorusunun cevabıdır. Katalog fotoğrafı yerine kendi tezgâhınızda çekilmiş gerçek buket fotoğrafı, gönderilen ile gösterilen arasındaki farktan doğan şikâyeti de azaltır.</p>'
            '<p>Çiçekçide sipariş çoğu zaman WhatsApp\'tan tamamlanır: müşteri fotoğraf ister, not yazdırır, adres gönderir. Bu yazışmalar ölçülmüyorsa hangi reklamın sipariş getirdiği bilinmez ve bütçe tahminle yönetilir.</p>'
            '<h2 id="sonraki-adim">Ankara\'daki çiçekçiniz için nereden başlamalı?</h2>'
            '<p>Reklamdan önce üç soruya cevap vermenizi isteriz: hangi ilçelere aynı gün teslimat yapabiliyorsunuz, cironuzun ne kadarı buket, ne kadarı çelenk ve kurumsal sipariş, özel günlerde kaç siparişi kaldırabiliyorsunuz. Kampanyanın bölgesi, kelimeleri ve bütçesi bu üç cevaptan çıkar.</p>'
            '<p>Mesleğe özel ayrıntılar <a href="/google-cicekci-reklami-verme/">Google\'a çiçekçi reklamı verme</a> sayfamızda, şehirle ilgili genel çerçeve <a href="/ankara-google-ads/">Ankara Google Ads ajansı</a> sayfamızda. Dükkânınızı birlikte değerlendirmek için <a href="/iletisim/">ücretsiz ön görüşme</a> isteyebilirsiniz.</p>'),
        "sss": [
            ("Ankara'da çiçekçi reklamı vermek için ne kadar bütçe gerekir?", "Tek bir rakam yoktur; hedeflenen ilçelere, ürün türüne ve döneme göre değişir. Özel gün haftalarında tıklama fiyatları yükseldiği için bütçe aylık sabit bir tutar olarak değil, yılın takvimine göre planlanmalıdır."),
            ("Reklam sadece Ankara'da bulunanlara mı gösterilmeli?", "Çiçekçide genellikle hayır. Ankara'ya çiçek gönderen kişilerin önemli bir kısmı başka şehirdedir. Reklamı yalnızca şehirde bulunanlara göstermek bu siparişleri dışarıda bırakır."),
            ("Küçük bir çiçekçi büyük sipariş siteleriyle yarışabilir mi?", "Genel kelimelerde yarışmak pahalıdır. İlçe adlı aramalarda, aynı gün teslimatta ve çelenk gibi özel sipariş türlerinde yerel dükkân avantajlıdır; reklam bu alanlara odaklandığında bütçe daha verimli kullanılır."),
            ("Çiçekçi reklamı özel günden ne kadar önce açılmalı?", "Özel günden bir gün önce açılan reklam en pahalı rekabete girer ve değerlendirilecek veri bırakmaz. Reklamın düzenli yayında olması, özel gün haftasında ise bütçenin artırılması daha sağlıklı sonuç verir."),
        ],
        "kaynaklar": [
            ("Gelişmiş konum seçenekleri hakkında", "https://support.google.com/google-ads/answer/1722038?hl=tr"),
            ("Akıllı Teklif ile başarıya ulaşma", "https://support.google.com/google-ads/answer/6167141?hl=tr"),
            ("Google'da yerel sıralamanızı iyileştirme", "https://support.google.com/business/answer/7091?hl=tr"),
        ],
    },
    {
        "slug": "adanada-google-reklam-verme",
        "tarih": "2026-12-18", "etiket": "YENİ YAZI / 18 ARALIK 2026",
        "eyebrow": "ADANA / GOOGLE REKLAM",
        "title": "Adana'da Google'a Reklam Verme: Bu Şehre Özgü 5 Gerçek",
        "desc": "Adana'da Google reklam vermeden önce bilinmesi gerekenler: nehrin iki yakası, Tarsus'tan gelen tıklamalar, yaz mevsimi ve ilçe rekabeti.",
        "h1": "Adana'da Google'a Reklam Verme: Bu Şehre Özgü 5 Gerçek",
        "kart": "Nehrin iki yakası, Tarsus'tan gelen tıklamalar, yaz sıcağı: Adana'da Google reklamını başka şehirlerden ayıran beş şey.",
        "gorsel": ("/assets/yerel-seo-google-haritalar.webp", "Adana'da Google reklam verme: Google Haritalar ve yerel aramalarda görünen işletme", 2048, 1143),
        "wa": "Merhaba, Adana'da Google reklamı vermek istiyorum. İşletmem için görüşebilir miyiz?",
        "ozet": [
            "Adana tek bir pazar değildir; <strong>nehrin iki yakası iki ayrı bölgedir</strong>.",
            "“Adana” yazıp arayan herkes Adana'da değildir.",
            "Bu şehirde talep mevsimle birlikte yer değiştirir; bütçe de değiştirmelidir.",
            "Küçük bütçe bütün ile yayılınca kaybolur, <em>tek ilçede</em> görünür olur.",
        ],
        "govde": lambda: (
            '<p class="lead">Adana merkezli çalışan bir ajans olarak en çok duyduğumuz cümle şu: “İstanbul\'daki tanıdığım şöyle yaptırmış, bana da aynısını kurun.” Kurulmaz. Adana\'da Google\'a reklam verme işi, şehrin coğrafyası ve alışkanlıkları yüzünden başka bir hesap ister. Aşağıdaki beş madde, bu şehirde reklam verecek her işletmenin kampanyadan önce bilmesi gerekenler.</p>'
            '<h2 id="nehir">1. Nehrin iki yakası iki ayrı pazardır</h2>'
            '<p>Seyhan Nehri şehri ikiye böler: batıda Seyhan ve Çukurova, doğuda Yüreğir ve Sarıçam. Haritada yan yana duran bu ilçeler, trafiğin yoğun olduğu saatte birbirinden çok uzaktır. Çukurova\'daki bir çilingir Sarıçam\'dan gelen çağrıya zamanında yetişemez; yetişemediği her çağrı da boşa ödenmiş bir tıklamadır.</p>'
            '<p>Bu yüzden “Adana\'nın tamamına reklam verelim” cümlesi, acil ve yerinde hizmet veren işler için çoğu zaman yanlış başlangıçtır. Önce sorulacak soru şudur: yarım saat içinde gerçekten nereye gidebiliyorsunuz?</p>'
            '<h2 id="tarsus">2. “Adana” yazan herkes Adana\'da değildir</h2>'
            '<p>Adana\'nın batı sınırından Tarsus\'a kısa bir yol vardır ve iki şehir arasında her gün gidip gelen çok kişi bulunur. Google\'ın belgelerine göre varsayılan konum ayarı, hedeflediğiniz yerde bulunanların yanında o yere <em>ilgi gösterenleri</em> de kapsar. Sonuç: Tarsus\'tan, Mersin\'den, hatta İstanbul\'dan “Adana nakliyat” yazan kişi reklamınızı görebilir.</p>'
            '<p>Bu bazı işler için kayıp, bazıları için kazançtır. Adana\'ya çiçek göndermek isteyen kişi çoğu zaman başka şehirdedir; o tıklama değerlidir. Evine tesisatçı çağıracak kişi ise Adana\'da olmak zorundadır. Aynı ayar, iki işletmeden birine para kazandırır, diğerine kaybettirir.</p>'
            + kutu("Kaçınılması gereken hata", "Ceyhan, Kozan ve İmamoğlu gibi merkeze uzak ilçeleri “nasılsa Adana” diye aynı kampanyaya katmak. Oraya hizmet vermiyorsanız, o ilçelerden gelen her tıklama bütçenizden gider.", "uyari")
            + '<h2 id="mevsim">3. Bu şehirde talep mevsimle yer değiştirir</h2>'
            '<p>Adana\'nın yazı uzun ve serttir. Haziranda klima servisi arayanların sayısı ile ocak ayındaki sayı aynı değildir; kışın da kombi ve su tesisatı öne geçer. Nisandaki Portakal Çiçeği Karnavalı konaklama ve yeme içme aramalarını hareketlendirir.</p>'
            '<p>On iki ay aynı bütçeyle, aynı kelimelerle yayında kalan bir hesap, yılın yarısında gereğinden fazla, diğer yarısında gereğinden az harcar. Adana\'da reklam bütçesi sabit bir rakam değil, takvimle birlikte konuşulması gereken bir plandır.</p>'
            '<h2 id="telefon">4. Müşteri form doldurmaz, arar</h2>'
            '<p>Bizim gördüğümüz, Adana\'da hizmet arayan kişinin siteyi uzun uzun okumadığıdır: numarayı bulur ve arar ya da WhatsApp\'tan yazar. Sayfanın en altına saklanmış bir telefon numarası, bu şehirde kapalı dükkân gibidir.</p>'
            '<p>Bunun reklama etkisi doğrudandır. Reklam müşteriyi sayfaya getirir; sayfa onu ilk ekranda telefona ulaştıramıyorsa tıklama parası ödenmiş, iş alınmamış olur. Ayrıca gelen aramalar ölçülmüyorsa hangi reklamın iş getirdiğini kimse bilemez. Bu konuyu <a href="/blog/google-ads-butce-neden-bosa-gider/">bütçenin neden boşa gittiğini anlattığımız yazıda</a> açtık.</p>'
            '<h2 id="rekabet">5. Küçük bütçe bütün ile yayılınca kaybolur</h2>'
            '<p>Çekici, çilingir, nakliyat ve tesisat gibi işlerde Seyhan ve Çukurova\'da reklam veren çok işletme vardır. Sınırlı bir bütçeyi dört merkez ilçeye ve günün yirmi dört saatine yayarsanız, hiçbir yerde yeterince görünmezsiniz; para öğlene kadar biter ve akşamki aramayı rakibiniz alır.</p>'
            '<p>Aynı bütçe tek ilçeye ve işin en çok geldiği saatlere toplandığında tablo değişir. Adana\'da küçük işletmenin büyük işletmeye karşı kozu budur: herkesin her yerde olmaya çalıştığı bir şehirde, kendi mahallesinde ilk görünen olmak.</p>'
            '<h2 id="harita">Reklam tek başına yetmez: harita ve yorumlar</h2>'
            '<p>Adana\'da “yakınımdaki” ile biten aramaların büyük kısmı Google Haritalar\'da sonuçlanır. Reklamı gören kişi çoğu zaman işletmenin adını bir kez daha aratır ve yorumlara bakar. Reklam iyi, İşletme Profili boşsa müşteri güvenmez. İkisi birlikte çalıştığında reklamın getirdiği kişi, profildeki yorumla ikna olur. Yorum tarafını <a href="/blog/google-isletme-profili-yorum-artirma/">İşletme Profili yorumları yazımızda</a> anlattık.</p>'
            '<h2 id="sonraki-adim">Adana\'da reklam vermeyi düşünüyorsanız</h2>'
            '<p>İlk görüşmede bütçeden önce üç şeyi konuşuruz: hangi ilçelere gerçekten gidebiliyorsunuz, işiniz yılın hangi aylarında yoğun, müşteriniz Adana\'da mı yoksa Adana\'yı dışarıdan mı arıyor. Bu üç cevap, kampanyanın yarısını belirler. Reklamdan ne zaman sonuç beklemeniz gerektiğini de <a href="/blog/google-ads-ne-zaman-sonuc-verir/">ayrı bir yazıda</a> anlattık.</p>'
            '<p>Hizmetin kapsamı için <a href="/adana-google-ads/">Adana Google reklam ajansı</a> sayfamıza, kendi mesleğinize özel anlatım için <a href="/sektorler/">sektörel reklam rehberlerine</a> bakabilirsiniz. Hesabınızı birlikte değerlendirmek isterseniz <a href="/iletisim/">ücretsiz ön görüşme</a> isteyin.</p>'),
        "sss": [
            ("Adana'da Google reklam vermek için ne kadar bütçe gerekir?", "Tek bir rakam yoktur; iş türüne, hedeflenen ilçeye ve mevsime göre değişir. Sınırlı bütçeyle başlayan işletmeler için bütün ili hedeflemek yerine tek ilçeye ve işin yoğun olduğu saatlere odaklanmak daha sağlıklı bir başlangıçtır."),
            ("Adana'nın tamamına mı, tek ilçeye mi reklam verilmeli?", "Müşterinin yanına gittiğiniz acil ve yerinde hizmetlerde, gerçekten yetişebildiğiniz ilçelerle sınırlı kalmak gerekir. Nehrin karşı yakasından gelen ve yetişemediğiniz her çağrı boşa giden tıklamadır. Sipariş ya da randevuyla çalışan işlerde alan daha geniş tutulabilir."),
            ("Reklamıma neden Mersin ve Tarsus'tan tıklama geliyor?", "Google Ads'in varsayılan konum seçeneği, hedeflenen bölgede bulunanların yanında o bölgeye ilgi gösteren kişileri de kapsar. Başka şehirden “Adana” yazarak arama yapan kişi bu tanıma girer."),
            ("Adana'da Google reklamı mı, Google Haritalar mı daha önemli?", "İkisi birbirinin yerine geçmez. Reklam sizi aramanın en üstüne taşır; İşletme Profili ve yorumlar ise reklamı gören kişinin size güvenmesini sağlar. Yerel hizmetlerde ikisi birlikte çalıştığında sonuç verir."),
        ],
        "kaynaklar": [
            ("Gelişmiş konum seçenekleri hakkında", "https://support.google.com/google-ads/answer/1722038?hl=tr"),
            ("Hedeflediğiniz konumların dışından gelen tıklamaları önleme", "https://support.google.com/google-ads/answer/9376662?hl=tr"),
            ("Google'da yerel sıralamanızı iyileştirme", "https://support.google.com/business/answer/7091?hl=tr"),
        ],
    },
    {
        "slug": "google-ads-ne-zaman-sonuc-verir",
        "tarih": "2026-12-10", "etiket": "YENİ YAZI / 10 ARALIK 2026",
        "eyebrow": "GOOGLE ADS / BEKLENTİ VE SABIR",
        "title": "Google Ads Ne Zaman Sonuç Verir? Aç-Kapa Yapmanın Bedeli",
        "desc": "Google reklamı kaç günde sonuç verir? Reklam kontak anahtarı değildir: dört aşaması, kaba hesabı ve ilk yıl ile ikinci yıl arasındaki farkı sahadan anlatıyoruz.",
        "h1": "Google Ads Ne Zaman Sonuç Verir? Reklamı Aç-Kapa Yapmanın Bedeli",
        "kart": "Reklam kontak anahtarı değildir. Aç-kapa yapanların kaçırdığı hesap: ilk işin kârı değil, biriken müşteri.",
        "gorsel": ("/assets/google-ads-reklam-ziyaret-donusum.webp", "Google Ads reklamından ziyarete ve müşteriye dönüşüm süreci", 2048, 1143),
        "wa": "Merhaba, Google reklamından ne zaman ve ne kadar sonuç bekleyebileceğimi konuşmak istiyorum.",
        "ozet": [
            "Google Ads bir <strong>kontak anahtarı değildir</strong>; çevirdiğiniz an iş yağmaz.",
            "Reklamı üç günde bir açıp kapatmak, sabretmekten daha pahalıdır.",
            "Reklam sizi zengin etmez; <em>günde on işi on beşe</em> çıkarır ve bunun bir kısmı reklam gideridir.",
            "Asıl kazanç ilk işte değil, <strong>numaranızı kaydeden müşteride</strong> birikir.",
        ],
        "govde": lambda: (
            '<p class="lead">Çekiciden çiçekçiye, tesisatçıdan nakliyeciye kadar hemen her müşteride aynı sahneyi yaşıyoruz. Reklam sabah açılıyor, akşam telefon geliyor: “Para gitti, iş gelmedi.” İki gün sonra reklam kapatılıyor. Bir hafta sonra yeniden açılıyor. Sonra yine kapanıyor. Bu yazıyı o telefonları açan herkese aynı şeyi bir kez de yazılı anlatmak için kaleme aldık.</p>'
            '<h2 id="anahtar">Reklam kontak anahtarı değildir</h2>'
            '<p>Çoğu işletme sahibi Google\'a reklam vermeyi arabanın kontağını çevirmek ya da kapının kilidini açmak gibi düşünüyor: anahtarı çevirirsin, motor çalışır; kilidi açarsın, eve girersin. Google Ads böyle çalışmıyor. Reklamı yayına almak işin sonu değil, ilk günü.</p>'
            '<p>Bizim gözümüzde her reklam hesabı dört aşamadan geçer. Hangi aşamada olduğunuzu bilirseniz, o gün neye üzülüp neye üzülmeyeceğinizi de bilirsiniz.</p>'
            + tablo(["Aşama", "Ne oluyor", "Bu aşamada beklenmemesi gereken"], [
                ("1. Giriş", "Reklam yayına girer, ilk tıklamalar ve ilk aramalar gelir.", "Harcanan paranın aynı gün geri dönmesi"),
                ("2. Gelişme", "Veri birikir: hangi arama iş getiriyor, hangisi sadece para yiyor, görünmeye başlar.", "Her günün bir öncekinden iyi geçmesi"),
                ("3. Geliştirme", "İş getirmeyen kısım ayıklanır, getiren kısım güçlendirilir. Emeğin büyüğü buradadır.", "Dokunmadan kendi kendine düzelmesi"),
                ("4. Sonuçlandırma", "Bir işin size kaça mal olduğu belli olur; bütçe artık tahminle değil hesapla konuşulur.", "Bu noktaya ilk haftada varılması"),
            ])
            + '<p>Üçüncü aşamayı bilerek kısa yazdık. Orası her hesapta ayrı işler; çekicide yapılanla çiçekçide yapılan aynı değildir ve bizim asıl işimiz de odur.</p>'
            '<h2 id="reklam-disi">Sorun her zaman reklamda değildir</h2>'
            '<p>Reklam müşteriyi kapınıza kadar getirir. Kapıdan içeri girip girmeyeceği sizin tarafınıza bağlıdır. Telefon üçüncü çalışta açılmıyorsa, web sitesi telefonda geç açılıyorsa, numara sayfanın en altına saklanmışsa ya da fiyat sorana “sonra dönerim” deniyorsa, en iyi kurulmuş reklam da para yakar.</p>'
            '<p>Bu yüzden bir hesabı aldığımızda yalnızca reklama bakmayız; siteye, telefonun nasıl karşılandığına, işin kendisine de bakarız. Bazen çözülmesi gereken şey reklam değil, sitedeki tek bir sayfadır. Bunu duymak hoş olmayabilir ama reklam bütçesini artırmaktan ucuzdur. Telefonun neden çalmadığını ayrı bir yazıda anlattık: <a href="/blog/google-reklami-verdim-telefon-gelmiyor/">Google reklamı verdim, telefon gelmiyor</a>.</p>'
            '<h2 id="ac-kapa">Aç-kapa yapmak neden beklemekten pahalıdır?</h2>'
            '<p>Para cepten çıkarken insanın eli titrer; bunu anlıyoruz. Harcama ekranda saniye saniye görünür, kazanç ise gecikerek gelir. Reklamı kapatma isteği tam bu arada doğar.</p>'
            '<p>Ama her kapatıp açışta kaybedilen şey yalnızca o günlerin işi değildir. Google\'ın kendi belgeleri iki şeyi açıkça söylüyor. Birincisi, tıklama ile müşteri arasında bir gecikme vardır; bugün tıklayan kişi yarın ya da gelecek hafta arayabilir, bu yüzden son günlerin sonucu her zaman olduğundan kötü görünür. İkincisi, bir kampanyayı değerlendirmek için en az iki hafta ya da üç “dönüşüm döngüsü” (hangisi uzunsa) beklenmesi önerilir. Üç gün yayında kalıp kapatılan reklam, hakkında karar verilecek kadar veri bırakmaz. Yani kapattığınızda elinizde “işe yaramadı” bilgisi bile kalmaz; yalnızca harcanmış para kalır.</p>'
            + kutu("Sahada gördüğümüz", "Reklamı ayda dört kez açıp kapatan işletme, ay sonunda aynı parayı harcamış ama dört ayrı “ilk hafta” yaşamış olur. Hiçbirinde ikinci aşamaya geçilmez. En pahalı reklam, sürekli baştan başlayan reklamdır.", "uyari")
            + '<p>Bunun tersi de doğru: beklemek, gözü kapalı beklemek demek değildir. Aramalar ve WhatsApp mesajları ölçülüyorsa beklemenin bir anlamı vardır. Ölçülmüyorsa neyi beklediğinizi bilemezsiniz. Bu konuyu <a href="/blog/google-ads-butce-neden-bosa-gider/">bütçenin neden boşa gittiğini anlattığımız yazıda</a> açtık.</p>'
            '<h2 id="hesap">Kaba hesap: 1.000 lira, 10 tıklama, 3 iş</h2>'
            '<p>Şehir içi araç taşıma yapan bir çekiciyi düşünelim. Rakamlar temsili, mantık gerçek. Reklama 1.000 lira gitti ve karşılığında 10 tıklama geldi. Tıklama başına 100 lira; kâğıt üstünde pahalı duruyor. O on kişiden üçü aradı ve iş verdi.</p>'
            '<p>Sorulacak soru “tıklama kaç lira?” değil, “üç iş bana ne bıraktı?” sorusudur. Bir taşımanın bedelini siz bizden iyi bilirsiniz; üç işin toplamı 1.000 lirayı rahatça karşılıyorsa o reklam görevini yapmıştır. On tıklamadan bir iş çıksaydı hesap değişirdi. Reklamı yargılayacak rakam tıklama fiyatı değil, <strong>bir işin size kaça geldiğidir</strong>.</p>'
            '<h2 id="zenginlik">Google kimseyi zengin etmez; on işi on beş yapar</h2>'
            '<p>İkinci yanlış beklenti bunun tam tersi yönde: reklam verdim, para yağacak. Yağmaz. Dürüst tablo şuna benzer: günde on müşteriniz varsa, iyi yönetilen bir reklam bunu on beşe çıkarabilir. O fazladan beş işin iki ya da üçünün kazancı reklam giderine gider. Elinizde kârlı yapılmış iki-üç fazladan iş kalır.</p>'
            '<p>Küçük mü? Ayın otuz gününe yayınca küçük değil. Üstelik bu hesabın içinde görünmeyen iki kalem daha var: adınız o bölgede aranır hâle gelir ve her yeni müşteri bir numara demektir.</p>'
            '<h2 id="uzun-vade">Asıl kazanç ilk işte değil, kalan numarada</h2>'
            '<p>Reklamla gelen müşteri bir kez gelip kaybolmaz. Numaranız telefonunda kalır. Memnun kaldıysa bir dahaki sefer Google\'a yazmaz, doğrudan sizi arar; komşusuna, iş arkadaşına sizi söyler. O ikinci ve üçüncü iş için reklama tek kuruş ödemezsiniz.</p>'
            + kutu("Örnek hesap (temsili rakamlar)", "Bir işletme 2026 boyunca reklama 500.000 lira harcadı ve reklamdan gelen işlerden 350.000 lira kazandı diyelim. Kâğıt üstünde 150.000 lira açık var ve çoğu kişi burada reklamı keser. Ama 2027'ye girerken elinde bir yılda biriktirdiği müşteriler vardır. Onların tekrar araması ve tavsiyesi için ayrıca reklam parası ödenmez; ilk yılın açığını kapatan çoğu zaman ikinci yılın bu sessiz işleridir.")
            + '<p>Bu hesap iki şarta bağlı ve ikisini de saklamayalım. Birincisi, müşteri memnun kalmış olmalı; kötü yapılan işi hiçbir reklam geri getirmez. İkincisi, işinizin tekrar eden ya da tavsiyeyle yayılan bir tarafı olmalı. Ömründe bir kez alınan bir hizmette hesabın ilk işten çıkması gerekir.</p>'
            '<h2 id="kimler">Bu mantık hangi mesleklerde işler?</h2>'
            '<p>Çekici, taksi ve transfer, su tesisatçısı, elektrikçi, çilingir, nakliyat, çiçekçi: müşterinin telefona sarıldığı ve memnun kalınca numarayı sakladığı her işte. Bu mesleklerin her biri için arama davranışını ayrı ayrı yazdık; <a href="/sektorler/">sektörel Google reklam rehberlerinde</a> kendi işinizi bulabilirsiniz. Örneğin <a href="/google-cekici-reklami-verme/">Google\'a çekici reklamı verme</a> sayfası acil aramanın nasıl farklı davrandığını anlatır.</p>'
            '<p>Avukatlık, psikoloji, diyetisyenlik ve diş hekimliği gibi mesleklerde ücretli reklam mevzuatla sınırlıdır. Orada araç değişir (reklam yerine İşletme Profili ve organik görünürlük), mantık aynı kalır: bugün kazanılan danışan, yıllarca sizi tavsiye eden kişidir.</p>'
            '<h2 id="ne-zaman-durmali">Peki ne zaman “yeter” demeli?</h2>'
            '<p>Sabır tavsiyesi, sonsuza kadar para harcayın demek değildir. Şu üç durumda beklemek çözüm olmaz: aramalar ve mesajlar hiç ölçülmüyorsa, haftalar geçtiği hâlde tek bir arama gelmemişse, ya da gelen aramalar sürekli sizin yapmadığınız işi soruyorsa. Bunlar sabır sorunu değil kurulum sorunudur ve beklemekle düzelmez.</p>'
            '<p>Bizim <a href="/google-ads/">Google Ads yönetimi</a> hizmetinde ilk görüşmede konuştuğumuz şey bütçe değil, beklentidir: işiniz hangi hızda geri dönüş veren bir iş, ilk ay neye bakacağız, hangi rakamı görürsek devam, hangisini görürsek değişiklik. Bunu baştan konuşan müşteri reklamı üç günde kapatmıyor. Kendi işiniz için bu konuşmayı yapmak isterseniz <a href="/iletisim/">ücretsiz ön görüşme</a> isteyebilirsiniz.</p>'),
        "sss": [
            ("Google reklamı kaç günde sonuç verir?", "İşe göre değişir. Çekici, çilingir gibi acil hizmetlerde ilk aramalar aynı gün gelebilir; reklamın gerçekten işe yarayıp yaramadığına karar vermek için ise Google en az iki hafta ya da üç dönüşüm döngüsü beklenmesini önerir."),
            ("Reklamı kapatıp açmak zarar verir mi?", "Evet. Her kapatıp açışta reklam ilk haftasını yeniden yaşar ve hakkında karar verecek kadar veri birikmez. Aynı para harcanır ama hesap hiçbir zaman olgunlaşmaz."),
            ("Google Ads ile ilk yıl zarar etmek normal mi?", "Tekrar eden ya da tavsiyeyle büyüyen işlerde ilk yıl reklam gideri, reklamdan gelen ilk işlerin kazancını aşabilir. Fark çoğu zaman sonraki yıllarda, biriken müşterilerin reklamsız geri dönüşüyle kapanır. Bir kez alınan hizmetlerde ise hesabın ilk işten çıkması gerekir."),
            ("Tıklama pahalıysa reklam verilmez mi?", "Bakılacak rakam tıklama fiyatı değil, bir işin size kaça mal olduğudur. Tıklaması pahalı ama on tıklamadan üç iş çıkan bir reklam, tıklaması ucuz ama iş getirmeyen reklamdan kârlıdır."),
        ],
        "kaynaklar": [
            ("Akıllı Teklif öğrenme durumu hakkında", "https://support.google.com/google-ads/answer/13020501?hl=tr"),
            ("Akıllı Teklif performansını ölçmeye yönelik ipuçları", "https://support.google.com/google-ads/answer/6268633?hl=tr"),
            ("Müşterilerinizin dönüşüm gerçekleştirmesinin ne kadar sürdüğünü öğrenme", "https://support.google.com/google-ads/answer/6239119?hl=tr"),
            ("Akıllı Teklif ile başarıya ulaşma", "https://support.google.com/google-ads/answer/6167141?hl=tr"),
        ],
    },
    {
        "slug": "google-ads-butce-neden-bosa-gider",
        "tarih": "2026-12-10", "etiket": "YENİ REHBER / 10 ARALIK 2026",
        "eyebrow": "GOOGLE ADS / BÜTÇE YÖNETİMİ",
        "title": "Google Ads'te Bütçe Neden Boşa Gider? Hesaplarda Gördüğümüz 6 Hata",
        "desc": "Google reklamlarında para neden boşa gider? Ölçülmeyen WhatsApp ve aramalar, yanlış konum ayarı, sabırsız değişiklikler: 6 hata ve 10 dakikalık kontrol listesi.",
        "h1": "Google Ads'te Bütçe Neden Boşa Gider? Hesaplarda Gördüğümüz 6 Hata",
        "kart": "Ölçülmeyen aramalar, yanlış konum, sabırsız değişiklikler: bize gelen hesaplarda en sık gördüğümüz altı hata ve on dakikalık kontrol listesi.",
        "gorsel": ("/assets/google-ads-veri-analizi-hedefleme.webp", "Google Ads bütçe yönetimi için veri analizi ve hedefleme ekranı", 2048, 1143),
        "wa": "Merhaba, Google Ads bütçemin nereye gittiğini görmek istiyorum. Hesabıma bakabilir misiniz?",
        "ozet": [
            "Bütçenin boşa gitmesinin ilk nedeni azlığı değil, <strong>nereye gittiğinin ölçülmemesidir</strong>.",
            "Konum ayarının varsayılanı, bölgenizde <em>bulunmayan</em> kişileri de kapsar.",
            "İzlemek ile değiştirmek aynı şey değildir: her gün bakın, her gün değiştirmeyin.",
            "Çok tıklama iyi haber değildir; işe dönmeyen tıklama sadece faturadır.",
        ],
        "govde": lambda: (
            '<p class="lead">Bize gelen hesapların çoğunda sorun bütçenin küçüklüğü olmuyor. Sorun, paranın nereye gittiğini kimsenin bilmemesi oluyor: reklam yayında, tıklama geliyor, ay sonunda fatura kesiliyor; ama hangi aramanın telefon getirdiğini soran olduğunda cevap yok. Aşağıdaki altı hata, farklı sektörlerdeki hesaplarda tekrar tekrar karşılaştıklarımız.</p>'
            '<h2 id="olcum">1. WhatsApp ve arama dönüşümü kurulmamış</h2>'
            '<p>En pahalı hata bu, çünkü diğer bütün hataları görünmez kılıyor. Dönüşüm takibi yoksa Google Ads paneli size yalnızca tıklama sayısını gösterir. Tıklama ise müşteri değildir. Hangi kelimenin aramaya, hangisinin sadece ziyarete dönüştüğünü bilmeden yapılan her bütçe artışı tahmindir.</p>'
            '<h3>Hesabınızda nasıl anlarsınız?</h3>'
            '<p>Kampanya tablosundaki “Dönüşümler” sütununa bakın. Sıfırsa ya da sayı tıklama sayısına yakınsa (sayfa görüntüleme dönüşüm diye tanımlanmışsa) ölçüm yok demektir. İkinci durum daha sinsi: her şey yolunda görünür ama sayılan şey müşteri değildir.</p>'
            '<h3>Ne kurulmalı?</h3>'
            '<p>Türkiye\'de hizmet işletmelerinin müşterisi form doldurmaz; arar ya da WhatsApp\'tan yazar. Bu yüzden üç şey ölçülmeli: reklamdaki arama öğesine dokunma, sitedeki telefon numarasına dokunma ve WhatsApp butonuna dokunma. Bir ayrıntıyı bilmekte fayda var: Google\'ın belgesine göre mobil sitedeki numaraya tıklama ölçümü <em>görüşmeyi değil, tıklamayı</em> sayar. Yani bu sayı “kaç kişi aradı”yı değil, “kaç kişi aramaya niyetlendi”yi gösterir. Kusurlu ama hiç ölçmemekten kat kat iyi.</p>'
            + kutu("Örnek senaryo", "Bir oto kurtarma hesabı düşünün: en çok tıklamayı “çekici fiyatları” kelimesi alıyor ve hesap sahibi bunu en iyi kelimesi sanıyor. Arama ölçümü kurulduğunda tablo tersine dönebilir: fiyat soranlar numaraya dokunmuyor, aramalar “en yakın çekici” ve ilçe adlı sorgulardan geliyor. Bütçeyi artırmaya gerek kalmaz; yerini değiştirmek yeter.")
            + '<p>Kurulumun adımlarını <a href="/blog/google-ads-donusum-takibi-2026/">dönüşüm takibi rehberimizde</a> tek tek anlattık.</p>'
            '<h2 id="konum">2. Hedeflenen konum Google\'a doğru anlatılmamış</h2>'
            '<p>“Ben sadece Seyhan\'ı seçtim, neden İstanbul\'dan tıklama geliyor?” sorusunu çok duyuyoruz. Cevap, çoğu kişinin fark etmediği bir ayarda: Google Ads\'in varsayılan konum seçeneği, hedeflediğiniz yerde bulunanların yanında o yere <em>ilgi gösterenleri</em> de kapsar. Başka şehirden “Adana çilingir” yazan biri bu tanıma girer.</p>'
            '<h3>Kontrol kriteri</h3>'
            '<p>Kampanya ayarlarında Konumlar bölümünü açın, “Konum seçenekleri”ne girin. “Bulunma veya ilgi” seçiliyse ve işiniz müşterinin fiziksel olarak orada olmasını gerektiriyorsa, “Bulunma” seçeneğine geçin. Bu değişiklik gösterim sayısını azaltabilir. Azalan kısım, zaten size gelemeyecek olan kişilerdir.</p>'
            '<h3>Kaçınılması gereken hata</h3>'
            '<p>Bu ayarı herkes için kapatmak. Çiçekçi, transfer firması ya da otel gibi işlerde müşteri çoğu zaman başka şehirdedir ve sizin bölgenizi arar; onlar için “ilgi” seçeneği kazançtır. Kural şu: müşteriniz size gelirken ya da siz ona giderken aynı şehirde olmak zorundaysa “Bulunma”; değilse varsayılan kalabilir. Bir de hariç tutma var: gidemediğiniz ilçeleri hedeflememek yetmez, ayrıca hariç tutun.</p>'
            '<h2 id="sabir">3. Reklamın oturması beklenmiyor</h2>'
            '<p>Reklam pazartesi açılıyor, çarşamba telefon az diye teklif yükseltiliyor, cuma metin değişiyor, ertesi hafta kampanya baştan kuruluyor. Bu döngüdeki hesap hiçbir zaman dengeye gelmiyor, çünkü her büyük değişiklik sistemi yeniden başa sarıyor.</p>'
            '<h3>Google ne diyor?</h3>'
            '<p>Otomatik teklif stratejilerinde panelde görülen “Öğrenme” durumu en fazla yedi gün sürer; ama Google performansın oturması için bundan fazlasını, birkaç <em>dönüşüm döngüsünü</em> beklemeyi önerir. Dönüşüm döngüsü, tıklamadan müşteriye geçen süredir. Çekicide bu dakikalar, emlakta haftalardır; yani bekleme süresi takvime değil işinize bağlıdır.</p>'
            '<h3>İzlemek ile değiştirmek farklıdır</h3>'
            '<p>Burada sık yapılan yanlış çıkarım “o zaman iki hafta hiç bakmayalım” oluyor. Hayır: her gün bakın, ama dokunacağınız şeyi seçin. İlk iki hafta arama terimlerini okuyup alakasız kelimeleri engellemek serbest; bu sistemi bozmaz, temizler. Teklif stratejisini, bütçeyi ve kampanya yapısını ise aynı hafta içinde üst üste değiştirmeyin.</p>'
            '<h2 id="sektor">4. Her sektörün geri dönüş süresi aynı sanılıyor</h2>'
            '<p>Komşunuzun reklamı ilk gün telefon getirdi diye sizinki de getirmek zorunda değil. Sektörler arasındaki fark, reklamın kalitesinden değil müşterinin karar süresinden gelir.</p>'
            + tablo(["İş türü", "Müşterinin kararı", "Reklamı ne zaman yargılamalı"], [
                ("Acil hizmet: çekici, çilingir, tesisat", "Dakikalar içinde", "Birkaç gün yeterli veri verir"),
                ("Planlı hizmet: nakliyat, güzellik, çiçek", "Günler içinde, birkaç teklif alarak", "İki-üç hafta"),
                ("Uzun karar: emlak, proje satışı", "Haftalar, bazen aylar", "En az birkaç ay"),
            ])
            + '<p>Hatanın iki yönü var: acil hizmet reklamını aylarca “oturur” diye beklemek de, emlak reklamını bir haftada kapatmak da para kaybıdır. Kendi sektörünüzün arama davranışını <a href="/sektorler/">sektörel reklam rehberlerinde</a> ayrı ayrı anlattık.</p>'
            '<h2 id="rekabet">5. Rekabetin yüksek olduğu yerde bütçe sabit tutuluyor</h2>'
            '<p>Bazı sektör ve şehirlerde rakipler teklif yükselttikçe, aynı bütçeyle reklamınız sayfanın altına iner ya da hiç görünmez olur. Bunu “reklam bozuldu” diye yorumlamak yanlış; açık artırmadaki yeriniz değişmiştir. Google reklamın sırasını yalnızca teklife göre değil, reklam ve sayfa kalitesiyle birlikte hesaplar; yani her düşüşün çaresi para değildir.</p>'
            '<h3>Hangisi olduğunu iki sütun söyler</h3>'
            '<p>Kampanya tablosuna “Arama gösterim payı kaybı (bütçe)” ve “Arama gösterim payı kaybı (sıralama)” sütunlarını ekleyin. Bütçe kaybı yüksekse paranız gün bitmeden tükeniyor demektir. Sıralama kaybı yüksekse teklifiniz ya da reklam kaliteniz rakiplerin gerisindedir.</p>'
            + kutu("Kaçınılması gereken hata", "Bütçe kaybı yüksek diye hemen bütçeyi artırmak. Önce bölgeyi ve saatleri daraltın: günlük bütçesi öğlene kadar biten bir hesapta, yayını en çok iş getiren saatlere ve ilçelere indirmek çoğu zaman bütçe artırmaktan önce denenmesi gereken adımdır. Bütçe, ölçüm ve hedefleme düzgünken artırılır.", "uyari")
            + '<h2 id="kelime">6. Gereksiz tıklama getiren kelimeler engellenmiyor</h2>'
            '<p>Çok tıklama almak başarı gibi görünür; çoğu zaman tersidir. Geniş eşlemeli bir “çilingir” kelimesi, reklamınızı “çilingirlik kursu”, “çilingir maaşı” ve “kilit nasıl açılır” aramalarında da gösterebilir. Her biri ücretli tıklamadır ve hiçbiri müşteri değildir.</p>'
            '<h3>Haftalık rutin</h3>'
            '<p>Haftada bir gün arama terimleri raporunu açın. İş ilanı, kurs, “nasıl yapılır”, ücretsiz, ikinci el ve rakip marka adı içeren sorguları negatif anahtar kelime olarak ekleyin. İlk ay bu liste hızla büyür, sonra yavaşlar; ama hiç bitmez. Bir kez yapılıp bırakılan negatif kelime çalışması, üç ay sonra yeniden sızdırmaya başlar.</p>'
            '<h3>Kaçınılması gereken hata</h3>'
            '<p>Fazla engellemek. “Fiyat” kelimesini toptan engelleyen bir nakliyat hesabı, teklif almak isteyen gerçek müşteriyi de dışarıda bırakır. Engellemeden önce o sorgunun dönüşüm getirip getirmediğine bakın; bu yüzden birinci madde her şeyin önünde. Ayrıntısı <a href="/blog/google-ads-negatif-anahtar-kelimeler/">negatif anahtar kelimeler rehberinde</a>.</p>'
            '<h2 id="kontrol">On dakikalık hesap kontrolü</h2>'
            '<p>Kendi hesabınızı ya da ajansınızın yönettiği hesabı şu altı soruyla kontrol edebilirsiniz. Birine “hayır” diyorsanız, bütçenizin bir kısmı büyük olasılıkla boşa gidiyor.</p>'
            '<ol class="sector-steps">'
            '<li><h3>Arama ve WhatsApp dönüşüm olarak sayılıyor mu?</h3>Dönüşümler sütunu sıfır ya da tıklamaya eşitse hayır.</li>'
            '<li><h3>Konum seçeneği işinize uygun mu?</h3>Yerel hizmette “Bulunma” seçili olmalı.</li>'
            '<li><h3>Gidemediğiniz bölgeler hariç tutulmuş mu?</h3>Hedeflememek yetmez.</li>'
            '<li><h3>Son iki haftada yapı kaç kez değişti?</h3>Üst üste büyük değişiklik varsa sonuçlar yorumlanamaz.</li>'
            '<li><h3>Gösterim payını bütçe mi, sıralama mı kaybettiriyor?</h3>İkisinin çaresi farklıdır.</li>'
            '<li><h3>Arama terimleri en son ne zaman okundu?</h3>Bir aydan eskiyse sızıntı vardır.</li>'
            '</ol>'
            '<h2 id="ajans">Ajansla çalışıyorsanız sorulacak dört soru</h2>'
            '<p>Bu yazıdaki hataların çoğu kötü niyetten değil, takip edilmemekten doğar. Bir ajansla çalışıyorsanız şunları sormak sizin hakkınız: Reklam hesabı kimin adına açık? Hangi dönüşümler ölçülüyor? Arama terimleri raporunu görebilir miyim? Ay sonunda tıklama değil, arama ve iş sayısı raporlanıyor mu? Bizim <a href="/google-ads/">Google Ads yönetimi</a> hizmetinde hesap müşterinin adına açılır; ölçülen dönüşümler ve arama terimleri aylık raporda paylaşılır. Kendi hesabınız için <a href="/iletisim/">ücretsiz ön görüşme</a> isteyebilirsiniz.</p>'),
        "sss": [
            ("Google Ads bütçem neden çabuk bitiyor?", "En sık nedenler; alakasız aramalarda görünmek, hizmet vermediğiniz bölgelerden tıklama almak ve reklamın tüm gün yayında olmasıdır. Arama terimleri raporu, konum seçeneği ve reklam zamanlaması ilk bakılacak üç yerdir."),
            ("Reklamın oturması ne kadar sürer?", "Google'a göre panelde görülen Öğrenme durumu en fazla yedi gün sürer; performansın dengelenmesi ise birkaç dönüşüm döngüsü alır. Dönüşüm döngüsü sektöre göre değişir: acil hizmetlerde günler, emlak gibi uzun kararlı işlerde haftalar."),
            ("Çok tıklama almam iyi bir şey değil mi?", "Yalnızca tıklamalar aramaya ya da mesaja dönüyorsa. Dönüşüm takibi olmadan tıklama sayısı, reklamın işe yaradığını göstermez; sadece ne kadar harcadığınızı gösterir."),
            ("Rekabet yüksekse bütçeyi artırmak şart mı?", "Her zaman değil. Önce gösterim payını bütçenin mi sıralamanın mı kaybettirdiğine bakılır. Bütçe kaybında bölge ve saat daraltmak, sıralama kaybında reklam ve sayfa kalitesini iyileştirmek çoğu zaman bütçe artırmadan önce denenir."),
        ],
        "kaynaklar": [
            ("Telefon araması dönüşüm izleme hakkında", "https://support.google.com/google-ads/answer/6100664?hl=tr"),
            ("Mobil web sitesindeki telefon numarası tıklamalarını ölçme", "https://support.google.com/google-ads/answer/6095878?hl=tr"),
            ("Gelişmiş konum seçenekleri hakkında", "https://support.google.com/google-ads/answer/1722038?hl=tr"),
            ("Hedeflediğiniz konumların dışından gelen tıklamaları önleme", "https://support.google.com/google-ads/answer/9376662?hl=tr"),
            ("Akıllı Teklif öğrenme durumu hakkında", "https://support.google.com/google-ads/answer/13020501?hl=tr"),
            ("Gösterim payı verilerini alma", "https://support.google.com/google-ads/answer/7103314?hl=tr"),
            ("Reklam Sıralaması hakkında", "https://support.google.com/google-ads/answer/1722122?hl=tr"),
            ("Negatif anahtar kelimeler hakkında", "https://support.google.com/google-ads/answer/2453972?hl=tr"),
        ],
    },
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


def ek_yazilar():
    """_makale/yazilar/*.py dosyalarındaki YAZI sözlüklerini tarih sırasıyla yükler."""
    kl = os.path.join(KOK, "_makale", "yazilar")
    liste = []
    for ad in sorted(os.listdir(kl)) if os.path.isdir(kl) else []:
        if ad.endswith(".py"):
            alan = {"kutu": kutu, "tablo": tablo, "adimlar": adimlar}
            exec(compile(open(os.path.join(kl, ad), encoding="utf-8").read(), ad, "exec"), alan)
            liste.append(alan["YAZI"])
    return liste


def main():
    idx = oku("index.html")
    header = re.search(r'(<header class="site-header">.*?</header>)', idx, re.S).group(1)
    footer = re.search(r'(<footer class="site-footer">.*?</footer>)', idx, re.S).group(1)
    betik = re.search(r"(<!-- Google tag \(gtag\.js\) -->.*?)</head>", idx, re.S).group(1).strip()
    yuzen = re.search(r'(<a class="float-instagram".*?</div>)\s*(?:<script|</body>)', idx, re.S).group(1)
    sm = oku("sitemap.xml")
    blog = oku("blog/index.html")
    for y in YAZILAR + ek_yazilar():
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
        govde = y["govde"]()
        sayfa = "".join([
            '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#FFFFFF">',
            '<title>%s</title><meta name="description" content="%s"><meta name="robots" content="index,follow"><link rel="canonical" href="%s">' % (e(y["title"]), e(y["desc"]), url),
            '<meta property="og:type" content="article"><meta property="og:locale" content="tr_TR"><meta property="og:site_name" content="Web Portal Faaliyetleri"><meta property="og:title" content="%s"><meta property="og:description" content="%s"><meta property="og:url" content="%s"><meta property="og:image" content="%s"><meta name="twitter:card" content="summary_large_image">'
            % (e(y["title"]), e(y["desc"]), url, ALAN + g),
            '<link rel="stylesheet" href="/assets/css/style.css"><link rel="stylesheet" href="/assets/css/sektor.css">',
            "".join('<script type="application/ld+json">%s</script>' % json.dumps(x, ensure_ascii=False) for x in ld), "\n", betik, "</head><body>", header,
            '<main><nav class="sector-crumbs" aria-label="Sayfa yolu"><a href="/">Ana sayfa</a> / <a href="/blog/">Blog</a> / %s</nav>' % e(y["h1"]),
            '<article class="section legal-page" style="max-width:980px"><div class="eyebrow">%s</div><h1>%s</h1>' % (e(y["eyebrow"]), e(y["h1"])),
            '<p class="post-meta"><span>Yazan: <a href="/hakkimizda/">Web Portal Faaliyetleri</a></span><span>Güncelleme: <time datetime="%s">%s</time></span><span>Okuma süresi: yaklaşık %d dakika</span></p>'
            % (y["tarih"], tarih_yaz(y["tarih"]), max(2, round(len(re.sub(r"<[^>]+>", " ", govde).split()) / 180))),
            ('<aside class="post-summary" aria-label="Özet"><strong>Bu yazıdan aklınızda kalması gerekenler</strong><ul>%s</ul></aside>' % "".join("<li>%s</li>" % x for x in y["ozet"])) if y.get("ozet") else "",
            govde,
            '<figure class="sector-figure" style="margin:36px 0"><img src="%s" alt="%s" width="%d" height="%d" loading="lazy" decoding="async" style="aspect-ratio:auto"></figure>' % (g, e(galt), gw, gh),
            '<aside class="cta-inline"><div><strong>Hesabınıza ücretsiz bakalım</strong><span>Kısa bir ön görüşmede durumunuzu inceleyip size uygun adımı söyleyelim.</span></div><div class="actions"><a class="btn whatsapp-cta" href="%s" target="_blank" rel="noopener noreferrer">WhatsApp\'tan yazın</a><a class="btn btn-primary" href="tel:+905451944026">Hemen arayın</a></div></aside>' % wa,
            '<h2 id="sss">Sıkça sorulan sorular</h2><div class="sector-faq">%s</div>' % "".join(
                "<details%s><summary><h3>%s</h3></summary><p>%s</p></details>" % (" open" if i == 0 else "", e(q), e(a)) for i, (q, a) in enumerate(y["sss"])),
            ('<h2 id="kaynaklar">%s</h2><p>%s</p><ul class="post-sources">%s</ul>'
             % (e(y.get("kaynak_baslik", "Resmî Google kaynakları")), html.escape(y.get("kaynak_notu", "Bu yazıdaki teknik bilgiler Google'ın kendi yardım belgelerine dayanır:"), quote=False), "".join('<li><a href="%s" target="_blank" rel="noopener noreferrer">%s</a></li>' % (u, e(t)) for t, u in y["kaynaklar"]))) if y.get("kaynaklar") else "",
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
