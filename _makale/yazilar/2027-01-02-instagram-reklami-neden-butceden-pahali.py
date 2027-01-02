# -*- coding: utf-8 -*-
YAZI = {
    "slug": "instagram-reklami-neden-butceden-pahali",
    "tarih": "2027-01-02", "etiket": "YENİ YAZI / 2 OCAK 2027",
    "eyebrow": "META REKLAMLARI / FATURA",
    "title": "Instagram Reklamı Neden Yazdığınız Bütçeden Pahalıya Geliyor?",
    "desc": "Instagram reklamına 1.000 TL yazdınız, karttan fazlası çekildi. Konum ücreti, KDV ve iPhone'daki Apple payı nedir, 1 Ocak 2027'de ne değişti?",
    "h1": "Instagram Reklamına 1.000 TL Yazdım, Neden Daha Fazla Ödedim?",
    "kart": "Panelde 1.000 TL, kart ekstresinde 1.260 TL. Aradaki farkın adı ne, hangisinden kaçınabilirsiniz, yılbaşında ne ucuzladı?",
    "gorsel": ("/assets/web-portal-faaliyetleri-dijital-pazarlama.webp", "Dijital reklam, veri ve performans ekranlarını bir arada gösteren kolaj", 2048, 1143),
    "wa": "Merhaba, Instagram ve Google reklam bütçemi planlamak istiyorum. Görüşebilir miyiz?",
    "ozet": [
        "Yazdığınız bütçe yalnızca reklamın kendisidir; <strong>konum ücreti ve KDV</strong> üstüne gelir.",
        "Türkiye'de gösterilen reklamın konum ücreti 1 Ocak 2027'de <strong>%5'ten %2,5'e</strong> indi.",
        "iPhone uygulamasından öne çıkarılan gönderide bir de <strong>%30 Apple payı</strong> var.",
        "Apple payından kaçınmak mümkün: aynı işi <strong>tarayıcıdan</strong> yapmak yeterli.",
    ],
    "govde": lambda: (
        '<p class="lead">Diyelim kuaför salonunuzun yılbaşı paylaşımını Aralık\'ta öne çıkardınız. Panel 1.000 TL harcandığını söylüyor, kart ekstresinde 1.260 TL yazıyor. Kimse hesabınıza girmedi. O 260 TL iki ayrı kalemden oluşuyor ve ikisi de reklamı hazırlarken yazdığınız bütçenin dışında duruyor.</p>'
        '<h2 id="kalemler">260 TL nereye gitti?</h2>'
        '<p>İlk kalemin adı <em>konum ücreti</em>. Birçok ülke, büyük internet şirketlerinin o ülkede kazandığı reklam gelirinden dijital hizmet vergisi alıyor; Türkiye de bunlardan biri. Meta bu yükü uzun süre kendisi taşıdı. 1 Temmuz 2026\'dan beri reklam verene ayrı bir satır olarak yansıtıyor.</p>'
        '<p>İkinci kalem KDV. Dikkat edilecek nokta, KDV\'nin yalnızca reklama değil, reklam ile konum ücretinin toplamına uygulanması. Yani ücretin de vergisini ödüyorsunuz.</p>'
        '<h2 id="yeni-oran">1 Ocak\'ta fark biraz küçüldü</h2>'
        '<p>24 Aralık 2025 tarihli 10767 sayılı Cumhurbaşkanı Kararı, dijital hizmet vergisini iki adımda indirdi: 2026 için yüzde 5, 1 Ocak 2027\'den itibaren yüzde 2,5. Meta\'nın Türkiye için uyguladığı konum ücreti de aynı gün aynı orana geçti. Vergi numarası girilmemiş bir hesapta 1.000 TL\'lik harcama şöyle değişiyor:</p>'
        + tablo(["Kalem", "31 Aralık 2026'ya kadar", "1 Ocak 2027'den itibaren"], [
            ("Reklam harcaması", "1.000 TL", "1.000 TL"),
            ("Konum ücreti", "50 TL (%5)", "25 TL (%2,5)"),
            ("KDV (%20)", "210 TL", "205 TL"),
            ("Karttan çıkan", "1.260 TL", "1.230 TL"),
        ])
        + '<p>Her 1.000 TL için 30 TL küçük görünür. Ayda 30.000 TL harcayan bir mobilyacı için ayda 900 TL eder. Yeni yıl bütçesini geçen yılın rakamıyla yaptıysanız bir kez daha bakın.</p>'
        '<h2 id="nerede">Ücret sizin adresinize değil, izleyicinin yerine bakıyor</h2>'
        '<p>Konum ücretini belirleyen, şirketinizin nerede olduğu değil, reklamın nerede görüldüğü. Bu ayrım yurt dışına satış yapanlar için önemli. Antalya\'daki bir otel reklamını Avusturya\'daki tatilciye gösterirse o gösterimler için Türkiye\'nin değil Avusturya\'nın oranı, yüzde 5 işler. Birleşik Krallık\'ta oran yüzde 2; Fransa, İtalya ve İspanya\'da yüzde 3.</p>'
        '<p>Kampanya birkaç ülkeye birden gidiyorsa pay, her ülkedeki gösterime göre ayrılıyor. Listede olmayan bir ülkede ise bu ücret yok.</p>'
        '<h2 id="panel">Panel neden bunu göstermiyor?</h2>'
        '<p>Çünkü Reklam Yöneticisi reklamın performansını anlatır, faturayı değil. Konum ücreti oradaki harcama sütununa eklenmez; faturada ve ödeme bölümünde ayrı satırda durur. “Bir mesaj bana 40 TL\'ye geldi” diyorsanız ve bu rakamı panelden aldıysanız, cebinizden çıkan para biraz daha fazladır.</p>'
        + kutu("Hesap örneği", "Panelde 4.000 TL harcama ve 100 mesaj görünüyor: mesaj başına 40 TL. 2027 oranlarıyla konum ücreti 100 TL, KDV 820 TL, toplam 4.920 TL. Vergi numarası girilmemiş hesapta mesajın gerçek bedeli yaklaşık 49 TL.")
        + '<p>Google reklamıyla Instagram reklamını karşılaştırırken de iki tarafı aynı yerden okuyun: ya ikisi de panelden ya ikisi de ekstreden. Biri vergili, biri vergisiz karşılaştırma yanlış karar verdirir. Hangi sonucun sayılacağını <a href="/blog/google-ads-donusum-takibi-2026/">dönüşüm takibi</a> yazısında anlattık.</p>'
        '<h2 id="iphone">Telefonunuz iPhone ise üçüncü bir kalem var</h2>'
        '<p>Bu en pahalısı ve en az bilineni. Apple, uygulama içinde satılan dijital hizmetlerden pay alıyor ve “gönderiyi öne çıkar” düğmesini de böyle bir hizmet sayıyor. Meta, Haziran 2024 duyurusunda Facebook ve Instagram\'ın iPhone uygulamasından yapılan öne çıkarma ödemelerine yüzde 30 Apple hizmet ücreti eklendiğini, uygulamanın ABD dışında Temmuz 2024\'te başladığını yazdı. Parayı alan Meta değil, Apple.</p>'
        '<p>Bir fark daha var: uygulamadan yapılan öne çıkarmada para önceden yükleniyor. Ücret de o yüklemeye uygulanıyor.</p>'
        '<p>İyi haber, bu kalemin zorunlu olmaması. Ödeme hangi kapıdan yapılırsa ona göre değişiyor:</p>'
        + tablo(["Reklamı nereden verdiniz?", "Apple payı"], [
            ("iPhone'daki Instagram ya da Facebook uygulaması", "Var, %30"),
            ("iPhone'un tarayıcısından instagram.com ya da facebook.com", "Yok"),
            ("Bilgisayardan", "Yok"),
            ("iPhone'daki Meta Ads Manager (Reklam Yöneticisi) uygulaması", "Yok; Apple burada doğrudan ödemeye izin veriyor"),
        ])
        + kutu("Onay ekranını okuyun", "Apple payıyla ilgili resmî açıklamalar 2024 tarihli. Kural o günden bu yana değişmiş olabilir. Öde düğmesine basmadan önce ekrandaki toplamı, yazdığınız bütçeyle yan yana koyun; fark varsa çıkın ve aynı işi tarayıcıdan deneyin.", "uyari")
        + '<h2 id="vergi-no">Vergi numarası girince KDV siliniyor mu?</h2>'
        '<p>Faturadan siliniyor, hayatınızdan silinmiyor. Hesaba vergi kimlik numarası eklenince Meta KDV\'yi tahsil etmiyor; bu kez KDV\'yi işletme kendisi, 2 No.lu beyannameyle bildirip ödüyor. Şartları taşıyan işletme aynı tutarı öteki KDV beyannamesinde indirebiliyor. “Numarayı girdim, yüzde 20 ucuzladı” diye sevinip beyanı atlamak, sonradan vergi borcu olarak dönebilecek bir hata.</p>'
        '<p>İnternet reklamlarında bir de yüzde 15 stopaj konusu var ve onu kesip bildirmesi gereken, ödemeyi yapan taraf. Bu bölüm vergi danışmanlığı değildir; mükellefiyet türünüze göre değiştiği için faturaları toplu hâlde mali müşavirinize götürün. Meta\'nın belgesini tek başına değil, banka ekstresiyle birlikte saklayın.</p>'
        '<h2 id="geriye">Bütçeyi tersten hesaplayın</h2>'
        '<p>En sade çözüm, panele cebinizdeki parayı değil, vergiler düşüldükten sonra kalanı yazmak. Vergi numarası girilmemiş bir hesapta 2027 için bölen 1,23: önce yüzde 2,5, üstüne yüzde 20.</p>'
        '<ul><li>Karttan toplam <strong>5.000 TL</strong> çıksın istiyorsanız panele yaklaşık 4.065 TL.</li>'
        '<li>Toplam <strong>10.000 TL</strong> ise yaklaşık 8.130 TL.</li></ul>'
        '<p>Bu hesap reklam tamamen Türkiye\'de gösteriliyorsa geçerli. Apple payı da içinde değil, çünkü onu ödememek elinizde.</p>'
        '<p>Karttan çekilen tutar bütün bunlardan sonra da tutmuyorsa sebep vergi olmayabilir: birkaç günün harcaması tek çekimde toplanmış ya da yoğun bir gün günlük tutarın üstüne çıkmış olabilir. Aynı mantığın Google tarafındaki karşılığını <a href="/blog/google-ads-gunluk-butce-asimi/">günlük bütçe neden aşılır</a> yazısında rakamlarla gösterdik. Hesapta tanımadığınız bir kampanya görürseniz ise beklemeyin, erişimi olan kişileri kontrol edin.</p>'
        '<p>Paranın ne kadarının Instagram\'a, ne kadarının sizi zaten arayan kişiye ulaşan <a href="/google-ads/">Google reklamlarına</a> gideceği ayrı bir karar. Öne çıkarılan gönderi, o an hizmet aramayan birinin karşısına çıkar; çilingir için başka, butik için başka sonuç verir. Kendi işinize göre konuşmak isterseniz <a href="/iletisim/">iletişim</a> sayfasından yazabilirsiniz.</p>'),
    "sss": [
        ("Instagram reklamı neden yazdığım bütçeden fazla çekildi?", "Yazdığınız bütçeye konum ücreti ve KDV dahil değildir. 2027'de Türkiye'de gösterilen 1.000 TL'lik reklam, vergi numarası girilmemiş hesapta toplam 1.230 TL tutar. iPhone uygulamasından ödediyseniz Apple'ın hizmet ücreti de eklenmiş olabilir."),
        ("Meta konum ücreti Türkiye'de yüzde kaç?", "31 Aralık 2026'ya kadar %5 idi, 1 Ocak 2027'den itibaren %2,5. Oran işletmenin adresine göre değil, reklamın gösterildiği ülkeye göre uygulanır."),
        ("iPhone'dan öne çıkarırken Apple ücretini nasıl ödemem?", "Öne çıkarmayı instagram.com ya da facebook.com üzerinden, telefonun ya da bilgisayarın tarayıcısında yapın. Meta'nın duyurusuna göre bu yolda Apple hizmet ücreti uygulanmıyor."),
        ("Vergi numarası girersem KDV ödemez miyim?", "Meta'ya ödemezsiniz, ama KDV'yi 2 No.lu beyannameyle sizin bildirmeniz gerekir. Kendi durumunuzu mali müşavirinize sorun."),
    ],
    "kaynak_baslik": "Kaynaklar",
    "kaynak_notu": "Konum ücreti oranları, Meta'nın yardım sayfasını 16 ve 29 Aralık 2026'da inceleyen iki ayrı yayından alınmıştır. Apple payına ilişkin açıklamalar 2024 tarihlidir. Vergi bilgileri geneldir, mali müşavir görüşünün yerini tutmaz.",
    "kaynaklar": [
        ("Meta: Apple hizmet ücreti olmadan öne çıkarma duyurusu, Haziran 2024 (Korece)", "https://about.fb.com/ko/news/2024/06/new-ways-for-small-businesses-to-boost-and-avoid-apple-service-fees/"),
        ("MacRumors: Apple'ın öne çıkarma ücreti açıklaması (İngilizce)", "https://www.macrumors.com/2024/02/15/apple-responds-to-meta-boosted-posts-fee"),
        ("PwC Türkiye: 10767 sayılı karar ve dijital hizmet vergisi oranları", "https://www.pwc.com.tr/tr/hizmetlerimiz/vergi/bultenler/2025/dijital-hizmet-vergisi-oranini-degistiren-cumhurbaskani-karari-yayimlandi.html"),
        ("Digital Applied: Meta konum ücretleri rehberi (İngilizce)", "https://www.digitalapplied.com/blog/meta-europe-location-fees-july-2026-advertiser-guide"),
        ("omerb.co: Meta konum ücreti ve 2027 oranı", "https://omerb.co/rehber/meta-konum-ucreti"),
        ("Jon Loomer: Ülkelere göre konum ücretleri (İngilizce)", "https://www.jonloomer.com/meta-location-fees/"),
        ("Dijipo: Instagram reklamında KDV ve vergi numarası", "https://dijipo.com/blog/instagram-reklam-fiyatlari"),
        ("Muhasebe News: Yurt dışı reklam giderinde KDV, stopaj ve belge düzeni", "https://www.muhasebenews.com/meta-google-instagram-ve-facebook-reklam-giderlerinde-kdv-stopaj-ve-belge-duzeni-nasil-uygulanir/"),
    ],
}
