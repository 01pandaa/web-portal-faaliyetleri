# Günlük makale rehberi

## Bir makale nasıl eklenir
1. `_makale/yazilar/YYYY-AA-GG-slug.py` dosyasına `YAZI` sözlüğü yaz (örnek: `2026-12-30-google-ads-gunluk-butce-asimi.py`). `kutu`, `tablo`, `adimlar` yardımcıları hazırdır.
2. `python3 tools/build_blog_posts.py` (sayfa + blog kartı + sitemap). HTML'yi elle düzenleme.
3. `python3 _makale/kontrol.py slug` TAMAM demeden yayınlama.

Kaynak Google dışındaysa `"kaynak_baslik": "Kaynaklar"` ve `"kaynak_notu": "..."` alanlarını da doldur.

## Konu seçimi
- Önce `saha-notlari.md`. Yoksa işletme sahibinin gerçekten sorduğu tek bir soru.
- `ls blog` ve aşağıdaki konu günlüğü: aynı arama amacına sahip yazı varsa başka konu seç.
- Kümeler sırayla dönsün: Google Ads / Haritalar ve İşletme Profili / yerel SEO / web sitesi / Meta reklamları / sahte tıklama / sektör + şehir / güncel Google değişikliği. Üst üste iki gün aynı küme olmasın.
- Sektör + şehir yazısı haftada en çok bir; yalnızca o yere özgü, kaynağı olan gerçek fark varsa. Şehir adı değiştirilmiş kopya yok.

## Kaynak
- En az 3 kaynak, en az 2 farklı alan adından; en az biri birincil (Google/Meta belgesi, TÜİK, bakanlık, mevzuat, özgün araştırma).
- Kaynak sayfası açılıp okunur; açılamayan sayfa kaynak gösterilmez. Her rakam ve kural bir kaynağa dayanır.
- Kaynaktan cümle alınmaz, cümle sırası ya da başlık düzeni taklit edilmez. Birkaç kaynak okunur, kapatılır, sıfırdan yazılır.

## Dil
- Esnafla konuşur gibi: kısa, somut, sade. Somut bir sahneyle ya da doğrudan cevapla başla.
- Yasak: "Günümüzde", "Dijital dünyada", "Sonuç olarak", "Unutmayın ki", "Bu yazımızda", "hayati önem", boş övgü, anahtar kelime tekrarı.
- 700-1300 kelime. Başlık en çok 70, açıklama 110-165 karakter.
- Her yazının kurgusu farklı olsun; hep "5 hata / 6 neden" kalıbı kullanma.

## Sınırlar
- Uydurma müşteri, yaşanmamış olay, "bir müşterimizde gördük" anlatımı, sahte rakam ya da yorum yok. Kurgu gerekiyorsa "Diyelim" / "Hesap örneği" diye belli et.
- Nedenini anlat; kampanyayı baştan sona kurduracak ayrıntılı uygulama adımı verme.
- Sıralama, müşteri ya da kazanç garantisi yok. Rakip ajans adı verip kötüleme yok.
- Ajans fiyatı yazma; `/google-ads/` ve `/iletisim/` sayfalarına bağla.
- Konu ya da kaynak yetersizse o gün yayın yapma. Zayıf yazı, hiç yazı olmamasından kötüdür (Google ölçekli içerik politikası).

## Konu günlüğü
| Tarih | Slug | Küme | Cevapladığı soru |
|---|---|---|---|
| 2026-12-30 | google-ads-gunluk-butce-asimi | Google Ads | Google Ads günlük bütçemi neden aştı? |
| 2026-12-31 | google-isletme-profili-calisma-saatleri | Haritalar ve İşletme Profili | Haritada 7/24 açık yazmak sıralamayı yükseltir mi? |
| 2027-01-01 | web-sitesi-yenilenince-google-siralamasi | Web sitesi | Web sitemi yenilersem Google sıralamam düşer mi? |
| 2027-01-02 | instagram-reklami-neden-butceden-pahali | Meta reklamları | Instagram reklamı neden yazdığım bütçeden pahalıya geliyor? |
