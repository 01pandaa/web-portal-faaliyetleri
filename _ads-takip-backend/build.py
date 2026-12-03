#!/usr/bin/env python3
"""src/*.js modüllerini Supabase'e yapıştırılacak tek dosyada birleştirir.

Çıktı: supabase/functions/ads-takip/index.ts
Kullanım: python3 build.py   (src altında değişiklik yaptıktan sonra)
"""
import re, pathlib

ROOT = pathlib.Path(__file__).parent
ORDER = ['util', 'risk', 'db', 'googleads', 'blocker', 'index']   # bağımlılık sırası
out = ['// @ts-nocheck',
       '// BU DOSYA OTOMATİK ÜRETİLİR — elle düzenlemeyin. Kaynak: _ads-takip-backend/src, üretici: build.py',
       '// Supabase > Edge Functions > "ads-takip" işlevine tamamı yapıştırılır. "Verify JWT" KAPALI olmalıdır.', '']

for name in ORDER:
    code = (ROOT / 'src' / f'{name}.js').read_text(encoding='utf-8')
    # import { a, b } from './x.js'  →  const { a, b } = __x;
    code = re.sub(r"^import \{([^}]+)\} from '\./(\w+)\.js';$", lambda m: f"const {{{m.group(1)}}} = __{m.group(2)};", code, flags=re.M)
    # import * as n from './x.js'    →  const n = __x;
    code = re.sub(r"^import \* as (\w+) from '\./(\w+)\.js';$", lambda m: f"const {m.group(1)} = __{m.group(2)};", code, flags=re.M)
    names = re.findall(r"^export (?:async )?(?:function|const|class) (\w+)", code, flags=re.M)
    code = re.sub(r"^export (?=(?:async )?(?:function|const|class) )", '', code, flags=re.M)
    default = re.search(r"^export default (\w+);$", code, flags=re.M)
    code = re.sub(r"^export default \w+;$", '', code, flags=re.M)
    assert not re.search(r"^(import|export) ", code, flags=re.M), f'{name}: çözülmemiş import/export'
    ret = ', '.join(names + ([f'default: {default.group(1)}'] if default else []))
    body = '\n'.join(('  ' + l if l else l) for l in code.rstrip().split('\n'))
    out += [f'// ===== src/{name}.js =====', f'const __{name} = (() => {{', body, f'  return {{ {ret} }};', '})();', '']

out += ['''// ===== Supabase Edge Function girişi =====
const __env = Deno.env.toObject();
const __ctx = {
  // Yanıt döndükten sonra süren işler (Google Ads'e yazma gibi)
  waitUntil(p) {
    if (globalThis.EdgeRuntime && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(p);
    else Promise.resolve(p).catch((e) => console.error(e));
  },
};
Deno.serve((req) => __index.default.fetch(req, __env, __ctx));
''']
target = ROOT / 'supabase' / 'functions' / 'ads-takip' / 'index.ts'
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text('\n'.join(out), encoding='utf-8')
print(f'{target.relative_to(ROOT)} yazıldı ({len(target.read_text(encoding="utf-8").splitlines())} satır)')
