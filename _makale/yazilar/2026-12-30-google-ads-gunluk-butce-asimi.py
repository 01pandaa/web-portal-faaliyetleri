# -*- coding: utf-8 -*-
YAZI = {
    "slug": "google-ads-gunluk-butce-asimi",
    "tarih": "2026-12-30", "etiket": "YENİ YAZI / 30 ARALIK 2026",
    "eyebrow": "GOOGLE ADS / BÜTÇE",
    "title": "Google Ads Günlük Bütçeyi Neden Aşar? 500 TL Yazıp 900 TL Ödemek",
    "desc": "Google Ads günlük bütçenizi aştıysa hata değil, sistemin çalışma biçimi. Günlük ve aylık sınır, hafta sonu kapatmanın etkisi ve erken durdurmanın riski.",
    "h1": "Google Ads Günlük Bütçeyi Neden Aşıyor?",
    "kart": "500 TL yazdınız, panelde 900 TL görünüyor. Bu bir hata mı, fazla para mı ödediniz, asıl dikkat edilecek yer neresi?",
    "gorsel": ("/assets/google-ads-veri-analizi-hedefleme.webp", "Google Ads günlük bütçe ve harcama verilerinin incelendiği ekran", 2048, 1143),
    "wa": "Merhaba, Google Ads günlük bütçem aşılıyor. Hesabıma birlikte bakabilir miyiz?",
    "ozet": [
        "Yazdığınız tutar tavan değil, <strong>ortalamadır</strong>.",
        "Çoğu kampanyada tek günün sınırı bütçenin <strong>iki katı</strong>, ayın sınırı <strong>30,4 katıdır</strong>.",
        "Reklamı hafta sonu kapatmak aylık harcamayı kendiliğinden düşürmez.",
        "Aylık sınır, kampanyayı birkaç gün açıp kapatanı korumaz.",
    ],
    "govde": lambda: (
        '<p class="lead">Kampanyaya günde 500 TL yazdınız. Akşam panele baktınız, 900 TL gitmiş. İlk düşünce ya sistemin bozulduğu ya da birinin hesaba girdiği oluyor. Çoğu zaman ikisi de değil: “günlük bütçe” kutusuna yazılan rakam, sanıldığı şey değil.</p>'
        '<h2 id="ortalama">O kutuya yazdığınız şey bir tavan değil</h2>'
        '<p>Alanın tam adı <em>ortalama</em> günlük bütçe. Google bu rakamı ayın geneline yayar: aramanın az olduğu gün eksik harcar, yoğun olduğu gün üstüne çıkar. Klima servisi için sıcağın bastırdığı salı ile serin geçen perşembe aynı gün değildir; sistem de aynı davranmaz.</p>'
        '<p>Bu serbestliğin iki sınırı var:</p>'
        + tablo(["Sınır", "Nasıl hesaplanır", "500 TL yazdıysanız"], [
            ("Tek gün", "Ortalama günlük bütçenin 2 katı", "En çok 1.000 TL"),
            ("Bir ay", "Ortalama günlük bütçenin 30,4 katı", "En çok 15.200 TL"),
        ])
        + '<p>30,4 rastgele bir sayı değil; 365 günün 12\'ye bölümü. Demek ki 900 TL\'lik gün kuralın içinde. Bu hesap çoğu kampanya için geçerli. Dönüşüm başına ödeme yapılan kampanyalarda ise günlük sınır yok, yalnızca aylık sınır var.</p>'
        '<h2 id="hesap">Birden fazla kampanya varsa rakam katlanır</h2>'
        '<p>Sınır hesaba değil, kampanyaya konur. Her birine 500 TL yazılmış üç kampanyanız varsa hesabın yoğun bir gündeki toplamı 3.000 TL\'ye kadar çıkabilir. “Ben günde 500 lira ayırmıştım” cümlesi çoğu zaman burada bozulur: ayrılan para bir tane, kutu üç tanedir.</p>'
        '<h2 id="haftasonu">Hafta sonunu kapatınca para cebinizde kalmıyor</h2>'
        '<p>Pazar günü telefona bakan yok diye reklamı yalnızca hafta içi yayınlayan çok işletme var. Mantıklı bir karar; ama beraberinde yanlış bir beklenti geliyor: “Sekiz gün eksik yayın, sekiz gün eksik fatura.”</p>'
        '<p>Öyle işlemiyor. Google\'ın belgesine göre reklam takvimi aylık hedefi değiştirmez. Sistem yine 30,4 günlük tutara ulaşmaya çalışır, bunu da açık olan günlere daha fazla yükleyerek yapar.</p>'
        + kutu("Hesap örneği", "Günlük 500 TL, yalnızca hafta içi yayın, ayda 22 iş günü. Aylık sınır yine 15.200 TL. Bunu 22 güne bölünce açık gün başına yaklaşık 690 TL çıkar. Yani 500 yazıp düzenli olarak 700 civarı görmek bu düzende şaşırtıcı değildir.")
        + '<p>Ay sonunda gerçekten daha az ödemek istiyorsanız takvimi kısmak yetmez, günlük rakamı da ona göre indirmek gerekir.</p>'
        '<h2 id="ackapa">Aylık sınırın korumadığı kişi: üç gün açıp kapatan</h2>'
        '<p>Bu konuda az konuşulan taraf burası. Aylık sınır, fazla harcanan günün başka bir günle dengelenmesine dayanır. Denge için de günlerin geçmesi gerekir.</p>'
        '<p>Diyelim “bir deneyelim” dediniz, 500 TL yazdınız ve üç gün sonra kampanyayı durdurdunuz. O üç gün yoğun geldiyse her biri 1.000 TL\'ye dayanmış olabilir. Aklınızdaki 1.500 TL yerine 3.000 TL\'ye yaklaşan bir harcama görürsünüz ve ortada kural ihlali yoktur; dengeleyecek sakin günleri siz iptal ettiniz. Aç-kapa alışkanlığının öteki zararlarını <a href="/blog/google-ads-ne-zaman-sonuc-verir/">Google Ads ne zaman sonuç verir</a> yazısında anlattık.</p>'
        + kutu("Kısa denemede dikkat", "Birkaç günlük bir deneme yapacaksanız, günlük kutuya aklınızdaki rakamı değil, iki katını ödemeye razı olduğunuz rakamı yazın.", "uyari")
        + '<h2 id="ayortasi">Ay ortasında bütçeyi değiştirirseniz</h2>'
        '<p>Hesap o günden sonrası için yeniden yapılır: yeni günlük tutar, ayda kalan takvim günüyle çarpılır. Ayın bitmesine 10 gün kala 500 TL\'yi 800 TL yaptıysanız, kalan günlerde en çok 8.000 TL daha harcanır. Daha önce harcadığınız geri alınmaz, üstüne eklenir. Ayın başında hızlı gidip sonradan bütçeyi yükseltenler toplamı bu yüzden beklediklerinden yüksek bulur.</p>'
        '<h2 id="fatura">Panelde görünen ile faturaya yazılan</h2>'
        '<p>Nadiren, reklamın ürettiği maliyet bu sınırların da üstüne çıkar. O durumda fark size yazılmaz. Google\'ın kendi örneğinde günlük sınırı 20 TL olan bir kampanya 23 TL\'lik yayın alıyor; faturaya 20 TL geçiyor, kalan 3 TL Google\'da kalıyor. Panelde sınırın üstünde bir rakam görürseniz itiraz etmeden önce faturalanan tutara bakın, ikisi aynı şey değil.</p>'
        '<h2 id="ne-zaman">Ne zaman gerçekten endişelenmeli?</h2>'
        '<p>Bir günün pahalı geçmesi tek başına sorun değil. Şunlar sorun:</p>'
        '<ul><li>Harcama her gün iki kata yakınsa ve reklam takviminiz kısıtlı değilse.</li>'
        '<li>Tıklama artmış ama telefon ve WhatsApp aynı kalmışsa.</li>'
        '<li>Hesapta sizin açmadığınız bir kampanya ya da yapmadığınız bir bütçe değişikliği varsa.</li></ul>'
        '<p>İkinci maddede mesele bütçe değil, gelen trafiktir; <a href="/blog/google-ads-butce-neden-bosa-gider/">bütçe neden boşa gider</a> yazısı ve <a href="/bot-tiklama-onleme/">bot tıklama önleme</a> sayfamız oradan devam ediyor. Üçüncü maddede ise beklemeyin, hesaba kimlerin erişebildiğine hemen bakın.</p>'
        '<h2 id="planlama">Bütçeye günden değil aydan başlayın</h2>'
        '<p>İşletme sahibi parayı aylık düşünür, panel günlük sorar. Karışıklığın kaynağı bu. Ayda 9.000 TL ayırabiliyorsanız 30,4\'e bölün, günde yaklaşık 296 TL eder. Kampanya birden fazlaysa bu 296 TL\'yi aralarında paylaştırın, her birine ayrı ayrı yazmayın. Hangi kampanyanın ne kadar alacağı ise sektöre ve şehre göre değişir; <a href="/google-ads/">Google Ads yönetimi</a> dediğimiz işin önemli bir kısmı da bu dağılımdır.</p>'),
    "sss": [
        ("Google Ads günlük bütçemi neden aştı?", "Yazdığınız tutar ortalamadır. Çoğu kampanyada Google, yoğun bir günde bu tutarın iki katına kadar harcayabilir ve sakin günlerde daha az harcayarak ayı dengeler."),
        ("Bir ayda en çok ne kadar öderim?", "Çoğu kampanya için ortalama günlük bütçenizin 30,4 katı. Günlük 500 TL için bu 15.200 TL'dir ve her kampanya için ayrı hesaplanır."),
        ("Reklamı hafta sonu kapatırsam aylık harcamam düşer mi?", "Kendiliğinden düşmez. Reklam takvimi aylık hedefi değiştirmediği için sistem açık günlerde daha fazla harcamaya yönelir. Düşürmek için günlük bütçeyi de azaltmak gerekir."),
        ("Sınırın üstündeki harcama bana geri ödenir mi?", "Günlük ya da aylık sınırın üstünde kalan maliyet faturanıza yansıtılmaz. Bütçenizin üstünde ama sınırın içinde kalan harcama ise normaldir ve ödenir."),
    ],
    "kaynaklar": [
        ("Harcama sınırları hakkında", "https://support.google.com/google-ads/answer/10486637?hl=tr"),
        ("Ortalama günlük bütçeler hakkında", "https://support.google.com/google-ads/answer/6385083?hl=tr"),
        ("Fazla yayın ve ortalama günlük bütçeniz hakkında", "https://support.google.com/google-ads/answer/1704443?hl=tr"),
    ],
}
