# -*- coding: utf-8 -*-
"""Yayın öncesi denetim: python3 _makale/kontrol.py <slug>   (hata varsa 1 ile çıkar)"""
import glob, html, os, re, sys, xml.dom.minidom
K = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YASAK = ["günümüzde", "dijital dünyada", "dijital çağda", "sonuç olarak", "unutmayın ki", "bu yazımızda",
         "hayati önem", "vazgeçilmez", "turn0search", "oaicite", "garantili birinci"]
slug = sys.argv[1]
def metin(yol):
    s = open(yol, encoding="utf-8").read()
    m = re.search(r"<article.*?</article>", s, re.S) or re.search(r"<main.*?</main>", s, re.S)
    t = re.sub(r"<(script|style).*?</\1>|<aside class=\"cta-inline.*?</aside>", " ", m.group(0) if m else "", flags=re.S)
    return s, html.unescape(re.sub(r"<[^>]+>", " ", t)).lower()
def gram(t):
    w = re.findall(r"\w+", t); return {tuple(w[i:i+6]) for i in range(len(w)-5)}
yol = "%s/blog/%s/index.html" % (K, slug)
ham, t = metin(yol); hata = []
n = len(t.split())
if not 600 <= n <= 1600: hata.append("kelime sayısı %d (600-1600 olmalı)" % n)
hata += ["yasak ifade: " + y for y in YASAK if y in t]
b = html.unescape(re.search("<title>(.*?)</title>", ham).group(1)); d = html.unescape(re.search('name="description" content="(.*?)"', ham).group(1))
if len(b) > 70: hata.append("başlık %d karakter (en çok 70)" % len(b))
if not 110 <= len(d) <= 165: hata.append("açıklama %d karakter (110-165)" % len(d))
if len(re.findall("<h1", ham)) != 1: hata.append("tek h1 olmalı")
for h in set(re.findall(r'(?:href|src)="(/[^"#?]*)', ham)):
    p = K + h
    if not (os.path.isfile(p) or os.path.isfile(p.rstrip("/") + "/index.html")): hata.append("kırık iç bağlantı: " + h)
g = gram(t); enc = (0, "")
for f in glob.glob(K + "/blog/*/index.html"):
    if f != yol: enc = max(enc, (len(g & gram(metin(f)[1])) / max(1, len(g)), f.split("/")[-2]))
if enc[0] > 0.04: hata.append("metin %%%.1f oranında şununla aynı: %s" % (enc[0]*100, enc[1]))
xml.dom.minidom.parse(K + "/sitemap.xml")
for f in ("sitemap.xml", "blog/index.html"):
    if open(K + "/" + f, encoding="utf-8").read().count("/blog/%s/" % slug) != 1: hata.append(f + " içinde tam bir kez geçmeli")
print("%s: %d kelime, en yüksek benzerlik %%%.1f (%s)" % (slug, n, enc[0]*100, enc[1]))
print("\n".join("HATA " + h for h in hata) or "TAMAM"); sys.exit(bool(hata))
