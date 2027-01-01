# -*- coding: utf-8 -*-
YAZI = {
    "slug": "web-sitesi-yenilenince-google-siralamasi",
    "tarih": "2027-01-01", "etiket": "YENİ YAZI / 1 OCAK 2027",
    "eyebrow": "WEB SİTESİ / SİTE YENİLEME",
    "title": "Web Sitemi Yenilersem Google Sıralamam Düşer mi?",
    "desc": "Site yenilemek sıralamayı oynatabilir, ama riski tasarımdan çok değişen adresler ve silinen sayfalar doğurur. Google'ın kuralları ve tasarımcıya 5 soru.",
    "h1": "Web Sitemi Yenilersem Google'daki Yerimi Kaybeder miyim?",
    "kart": "Yeni site daha güzel oldu ama telefon sustu. Suç tasarımda mı, yoksa eski sayfaların adresinde mi?",
    "gorsel": ("/assets/teknik-seo-altyapi.webp", "Yenilenen bir web sitesinin teknik altyapısını ve arama verilerini temsil eden ekranlar", 2048, 1143),
    "wa": "Merhaba, web sitemi yenilemek istiyorum. Google sıralamamı korumak için görüşebilir miyiz?",
    "ozet": [
        "Yalnızca renk değişiyorsa Google tarafında sorun <strong>beklenmez</strong>.",
        "Sayfa adresleri değişiyorsa her eski adres, <strong>yeni karşılığına</strong> yönlendirilmeli.",
        "Hepsini ana sayfaya göndermek çözüm değil; Google bunu “sayfa yok” sayabilir.",
        "Yönlendirmeler <strong>en az 1 yıl</strong> açık kalır, eski alan adı da bırakılmaz.",
    ],
    "govde": lambda: (
        '<p class="lead">Diyelim bir nakliyat firmanız var. On yıllık siteniz telefonda zor okunuyordu, yenilettiniz. Herkes beğendi. Üç hafta sonra “evden eve nakliyat” diye arayanlar sizi bulamıyor. Böyle bir durumda ilk suçlanan tasarım olur; oysa önce bakılacak yer, eski sayfalarınızın adreslerine ne olduğudur.</p>'
        '<h2 id="ne-degisti">“Yenileme” dediğiniz işin hangisi?</h2>'
        '<p>Aynı kelimeyle birbirinden çok farklı işler anlatılıyor. Riski belirleyen de sitenin ne kadar güzelleştiği değil, altında nelerin değiştiği. Google\'ın arama ekibinden John Mueller\'ın yıllar içinde verdiği cevaplar ve Google\'ın taşıma belgeleri yan yana konunca şu tablo çıkıyor:</p>'
        + tablo(["Ne değişiyor?", "Sıralama açısından"], [
            ("Renkler, birkaç öğenin yeri", "Sorun beklenmez"),
            ("Tema: düzen, menü, iç bağlantılar", "Oynayabilir; yukarı da gidebilir aşağı da"),
            ("Yalnızca sunucu (hosting), adresler aynı", "Google'ın tarama hızı kısa süre düşebilir, sonra toparlar"),
            ("Alan adı, sayfalar birebir aynı", "Doğru yönlendirmeyle çoğunlukla sorunsuz; geçici dalgalanma olur"),
            ("Adresler, altyapı, tasarım ve menü hep birlikte", "En belirsiz durum"),
        ])
        + '<p>Son satır şaşırtıcı gelebilir. İşletme sahibi alan adını değiştirmekten korkar, “zaten site yapılıyor, hepsini elden geçirelim” demekten korkmaz. Mueller 2020\'de tam tersini anlattı: birebir bir alan adı taşıması çoğu zaman mesele olmaz; adresleri, altyapıyı, tasarımı ve iç bağlantıları değiştirmek ise arama performansını belirgin biçimde etkileyebilir.</p>'
        '<h2 id="adres">Google sitenizi değil, sayfalarınızı tanır</h2>'
        '<p>Eski sitede <em>/evden-eve-nakliyat.html</em> adresli bir sayfanız vardı. Google yıllardır onu biliyor, başka siteler ona bağlantı vermiş, müşteri sık kullanılanlara eklemiş. Yeni sitede aynı hizmet <em>/hizmetler/ev-tasima/</em> adresine geçti. Kimse aradaki bağı kurmadıysa Google\'ın gözünde eski sayfa kapandı, yerine de tanımadığı biri geldi.</p>'
        '<p>Bağı kuran şeye kalıcı yönlendirme (301) deniyor. Dükkân taşındığında kapıya asılan “yan sokaktayız” kâğıdı gibi düşünün; hem müşteriyi hem Google\'ı yeni yere götürür. Google, yönlendirmenin sayfanın bağlantılardan gelen değerini (PageRank) düşürmediğini belirtiyor.</p>'
        + kutu("En kolay ve en yanlış kestirme", "Bütün eski adresleri yeni ana sayfaya yönlendirmek. Parça eşya fiyatı arayan kişi kendini ana sayfada bulur, geri döner. Google da ilgisiz tek bir sayfaya toplanan yönlendirmeleri “sayfa bulunamadı” gibi değerlendirebildiğini söylüyor. Birkaç eski sayfayı gerçekten tek sayfada birleştirdiyseniz o başka; orada yönlendirme yerindedir.", "uyari")
        + '<p>Karşılığı olmayan, gerçekten kaldırdığınız bir hizmet varsa onu zorla bir yere bağlamaya gerek yok. “Sayfa yok” cevabı vermesi doğrusudur.</p>'
        '<h2 id="ayni-adres">Adresler aynı kaldı, yine de düştüm. Olur mu?</h2>'
        '<p>Olur. 2020\'de bir site sahibi Mueller\'a tam olarak bunu sordu: adresler ve yazılar aynı, yalnızca altyapı ve düzen değişmişti. Cevap evet oldu. Sayfa başlıkları, sayfaların birbirine verdiği bağlantılar ve yazının çevresindeki açıklamalar da değişmiş olabilir; bunların etkisi iyi yönde de olabilir, kötü yönde de.</p>'
        '<p>Küçük işletme sitesinde bunun tanıdık bir hâli var: eski sitede her hizmetin altında üç paragraf yazı bulunur, yeni tasarım “ferah dursun” diye onu tek cümleye ve bir simgeye indirir. Göz rahatlar. Ama “asansörlü taşıma yapıyor musunuz, sigorta var mı” sorusunun cevabı da o paragraflarla birlikte gitmiştir.</p>'
        '<h2 id="noindex">Açılış günü unutulan küçük kilit</h2>'
        '<p>Yeni site hazırlanırken Google\'a kapatılır, yarım hâli aramada çıkmasın diye. Doğru olan da budur. Kilit çoğunlukla sayfalara konan tek satırlık bir <em>noindex</em> notudur. Site yayına girdiğinde o satır kalırsa ziyaretçi hiçbir tuhaflık görmez, Google ise sayfaları listesine almaz. Google\'ın hem alan adı hem sunucu taşıma belgesinde bu engelin kaldırılması ayrıca hatırlatılıyor. Bu konunun temelini <a href="/blog/teknik-seo-nedir/">teknik SEO nedir</a> yazısında bulabilirsiniz.</p>'
        '<h2 id="sure">Dalgalanma ne kadar sürer?</h2>'
        '<p>Google geçici oynamanın normal olduğunu söylüyor ve orta boy bir sitede yeni adreslerin yerleşmesi için birkaç hafta, bazen daha fazlasını öngörüyor. Kesin bir gün vermiyor, çünkü her eski ve yeni adresin en az bir kez ziyaret edilmesi gerekiyor.</p>'
        '<p>Sahadan gelen rakamlar ise daha temkinli. Dan Taylor\'ın Search Engine Journal\'da Ocak 2025\'te yayımladığı çalışmada 892 alan adı değişikliği incelendi. Yeni adresin eskisinin tahmini trafiğini yakalaması ortalama 523 gün sürmüş, en hızlısı 19 günde toparlamış. Yüzde 17\'si 1.000 gün sonra hâlâ eski düzeyine gelmemiş.</p>'
        '<p>Bu rakamı doğru okumak lazım. Çalışma alan adını değiştirenlere ait, tasarım yenileyenlere değil. Trafik tahminle ölçülmüş, yönlendirmelerin düzgün yapılıp yapılmadığı da ayrıştırılmamış. Yine de bir şey anlatıyor: elinizde çalışan bir alan adı varsa, sırf kulağa daha hoş geliyor diye değiştirmeyin.</p>'
        '<h2 id="sorular">Sözleşmeden önce tasarımcıya sorulacak beş soru</h2>'
        '<p>Kod bilmeniz gerekmiyor. Karşınızdakinin bu sorulara hazırlıksız yakalanıp yakalanmadığı size yeter.</p>'
        + adimlar([
            ("Eski sayfalarımın listesini çıkardınız mı?", "<p>Hangi eski adresin hangi yeni adrese gideceği yazılı olmalı. En çok ziyaret alan ve başka sitelerden bağlantı alan sayfalar listenin başında durur.</p>"),
            ("Hangi yazılar kısalacak ya da silinecek?", "<p>“Hiçbiri” ya da “şu üçü” kabul edilebilir bir cevaptır. “Bakarız” değildir.</p>"),
            ("Her şeyi aynı gün mü değiştiriyoruz?", "<p>Google tek seferde tek değişiklik öneriyor. Alan adı da değişecekse önce o, sonra tasarım. Böylece bir düşüş olursa nereden geldiği anlaşılır.</p>"),
            ("Yönlendirmeler ve eski alan adı ne zaman kapanacak?", "<p>Google yönlendirmelerin en az bir yıl kalmasını istiyor; süresiz kalması ziyaretçi için daha iyi. Alan adı değiştiyse eskisinin ücretini de en az bir yıl ödeyin, başkası alıp kötüye kullanmasın.</p>"),
            ("Reklamların gittiği sayfaları kim güncelleyecek?", "<p>Google Ads eski adrese para ödeyerek ziyaretçi göndermeye devam eder. Reklamdaki, İşletme Profili'ndeki ve Instagram'daki bağlantılar açılış günü değişmeli.</p>"),
        ])
        + '<h2 id="bekle">Yenilemek için sakin ayı seçin</h2>'
        '<p>Google da taşımayı ziyaretin az olduğu zamana denk getirmeyi öneriyor. Nakliyatçı için bu, taşınmaların arttığı yaz ayları olmamalı. Açılıştan önce Search Console\'daki tıklamalarınızın bir çıktısını alın; “düştük mü” sorusu hafızayla değil, o kâğıtla cevaplanır. Rakamlar inerse panik yapıp siteyi yeniden değiştirmeden önce <a href="/blog/search-console-gosterim-dususu/">gösterim düşüşünü okuma</a> yazısına bakın.</p>'
        '<p>Bütün bunlar eski sitede kalın demek değil. Telefonda açılmayan, numarası bulunmayan bir site her gün müşteri kaçırır ve bunun bedeli birkaç haftalık dalgalanmadan ağır olabilir. Yenileyin, ama eski adreslerinizi yanınızda götürün. <a href="/web-tasarim/">Web tasarım</a> ve <a href="/seo/">SEO</a> işini ayrı ayrı değil, aynı masada konuşmak bu yüzden önemli. Mevcut sitenize birlikte bakmak için <a href="/iletisim/">iletişim</a> sayfasından yazabilirsiniz.</p>'),
    "sss": [
        ("Web sitesi yenilenince Google sıralaması düşer mi?", "Düşebilir de yükselebilir de. Yalnızca renk değişiyorsa sorun beklenmez. Sayfa adresleri, menü, başlıklar ya da metinler değişiyorsa sıralama oynayabilir; eski adresleri yeni karşılıklarına yönlendirmek riski azaltır."),
        ("Eski sayfaların hepsini ana sayfaya yönlendirsem olur mu?", "Hayır. Google, çok sayıda eski adresin ilgisiz tek bir sayfaya gönderilmesini “sayfa bulunamadı” gibi değerlendirebilir. Her sayfa kendi karşılığına gitmeli, karşılığı olmayan sayfa “yok” cevabı vermelidir."),
        ("301 yönlendirmeleri ne kadar süre kalmalı?", "Google en az bir yıl öneriyor. Eski adreslere hâlâ ziyaretçi geliyorsa daha uzun, mümkünse süresiz bırakmak daha iyidir."),
        ("Hosting değiştirmek sıralamayı etkiler mi?", "Sayfa adresleri aynı kalıyorsa Google'ın tarama hızında kısa süreli bir düşüş normaldir. Yeni sunucunun Googlebot'u engellememesi ve eski sunucunun ziyaret bitmeden kapatılmaması gerekir."),
    ],
    "kaynak_baslik": "Kaynaklar",
    "kaynak_notu": "Google'ın geliştirici ve yardım belgeleri ile arama sektörü yayınları. Google çalışanının sözleri 2020 ve 2021 tarihlidir. 892 alan adlık çalışma üçüncü taraf trafik tahminlerine dayanır.",
    "kaynaklar": [
        ("Google: Adresleri değişen siteyi taşıma (İngilizce)", "https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes"),
        ("Google: Hosting değiştirme (İngilizce)", "https://developers.google.com/search/docs/crawling-indexing/site-move-no-url-changes"),
        ("Google: Adres Değişikliği aracı (İngilizce)", "https://support.google.com/webmasters/answer/9370220?hl=en"),
        ("Search Engine Roundtable: Site yenilemeyi bölmek üzerine Mueller'ın cevabı (İngilizce)", "https://www.seroundtable.com/google-split-web-site-revamp-29827.html"),
        ("Search Engine Roundtable: Tema değişikliği ve sıralama (İngilizce)", "https://www.seroundtable.com/google-rankings-website-theme-32124.html"),
        ("Search Engine Journal: Sayfa düzeni sıralamayı etkileyebilir (İngilizce)", "https://www.searchenginejournal.com/changing-web-layout-can-affect-search-rankings/382700/"),
        ("Search Engine Journal: 892 alan adı taşıma çalışması (İngilizce)", "https://www.searchenginejournal.com/how-long-should-an-seo-migration-take/531219/"),
    ],
}
