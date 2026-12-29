-- =====================================================================
--  Lead Outreach Paneli — tablolar, günlük kota, tekilleştirme
--  Ads Takip şemasından SONRA çalıştırılır (public.users ve public.wpf_settings oradan gelir).
--  Yeniden çalıştırılabilir.
--
--  Tarayıcı bu tablolara HİÇ erişmez: tüm okuma/yazma "outreach" Edge Function üzerinden,
--  ajans yöneticisi oturumu doğrulandıktan sonra yapılır.
--  Gizli anahtarlar burada değil, wpf_settings tablosunda (or_* satırları) şifreli durur.
-- =====================================================================

-- ---------------------------------------------------------------- arama kampanyaları (şehir + sektör)
create table if not exists public.campaigns (
  id           uuid primary key default gen_random_uuid(),
  sehir        text not null,
  sektor       text not null,
  hedef_adet   integer not null default 50 check (hedef_adet between 1 and 200),
  son_arama_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (sehir, sektor)
);

-- ---------------------------------------------------------------- işletmeler
-- kaynak = 'google' olan satırlarda ad, telefon, adres, site, puan ve yorum sayısı YAZILMAZ:
-- Google yalnızca place_id'nin kalıcı saklanmasına izin verir. Bu bilgiler panel açıldığında
-- canlı çekilir. telefon_ozet, tekilleştirme için geri çevrilemeyen anahtarlı özettir (HMAC).
create table if not exists public.leads (
  id              uuid primary key default gen_random_uuid(),
  campaign_id     uuid references public.campaigns(id) on delete set null,
  kaynak          text not null default 'elle' check (kaynak in ('google','n8n','csv','elle','ornek')),
  place_id        text unique,
  sehir           text not null,
  sektor          text not null,
  isletme_adi     text,
  ilce            text,
  adres           text,
  telefon         text check (telefon ~ '^[2-5][0-9]{9}$'),   -- başında 0 / +90 olmadan 10 hane
  telefon_ozet    text unique,
  email           text,
  web_sitesi      text,
  puan            numeric(2,1),
  yorum_sayisi    integer,
  iletisim_kanali text not null default 'whatsapp' check (iletisim_kanali in ('whatsapp','email','telefon')),
  durum           text not null default 'yeni' check (durum in
                  ('yeni','analiz_edildi','onay_bekliyor','gonderildi','yanit_verdi','teklif_istedi','musteri_oldu','ret')),
  firsat_skoru    integer check (firsat_skoru between 0 and 100),
  etiket          text check (etiket in ('web_gbp','yenileme','ads_cagri','dusuk')),
  bulgular        jsonb not null default '[]'::jsonb,
  tespit          text,                          -- mesajdaki {tespit_edilen_eksik}
  mesaj           text,                          -- düzenlenen mesaj ({isletme_adi} yer tutucusuyla)
  notlar          text,
  izin_at         timestamptz,                   -- işletme WhatsApp'tan yazılmasına izin verdi
  iys_kontrol_at  timestamptz,                   -- İYS ret kontrolü yapıldı
  atlandi_at      timestamptz,
  gonderildi_at   timestamptz,
  ret_at          timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint leads_google_saklama check (kaynak <> 'google' or place_id is not null)
);
create index if not exists leads_durum_idx    on public.leads (durum, firsat_skoru desc nulls last);
create index if not exists leads_campaign_idx on public.leads (campaign_id);

-- ---------------------------------------------------------------- gönderim kaydı
create table if not exists public.message_logs (
  id          bigint generated always as identity primary key,
  lead_id     uuid not null references public.leads(id) on delete cascade,
  kanal       text not null default 'whatsapp' check (kanal in ('whatsapp','email','telefon')),
  mod         text not null check (mod in ('wa_link','cloud_api','n8n')),
  metin       text not null,
  durum       text not null default 'gonderildi' check (durum in ('sirada','gonderildi','hata')),
  hata        text,
  harici_id   text,
  gonderen    uuid references public.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists message_logs_gun_idx  on public.message_logs (created_at);
create index if not exists message_logs_lead_idx on public.message_logs (lead_id);

-- ---------------------------------------------------------------- panel ayarları (gizli olmayan)
create table if not exists public.settings (
  id           integer primary key default 1 check (id = 1),
  gunluk_kota  integer not null default 10 check (gunluk_kota between 1 and 10),
  gonderim_modu text not null default 'wa_link' check (gonderim_modu in ('wa_link','cloud_api','n8n')),
  mesaj_sablonu text not null,
  updated_at   timestamptz not null default now()
);
insert into public.settings (id, mesaj_sablonu) values (1,
'Merhaba {isletme_adi}, Web Portal Faaliyetleri''nden (Mikail Ağaç - 0545 194 40 26) ulaşıyorum. {sehir} bölgesindeki Google Haritalar ve arama sonuçlarını incelerken işletmenizle ilgili kısa bir fırsat notu çıkardım ({tespit_edilen_eksik}). Daha fazla telefon/randevu talebi için Google Ads ve web sitesi tarafında kısa bir özet paylaşmamı ister misiniz?

İstemezseniz "hayır" yazmanız yeterli, bir daha yazmam.')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- updated_at
create or replace function public.or_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
  for each row execute function public.or_touch_updated_at();

-- ---------------------------------------------------------------- kota
-- Gün, Türkiye saatine göre döner. Hatalı gönderimler kotadan düşmez.
create or replace function public.or_bugun_gonderilen() returns integer
language sql stable set search_path = '' as $$
  select count(*)::int from public.message_logs
   where kanal = 'whatsapp' and durum <> 'hata'
     and created_at >= (date_trunc('day', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul');
$$;

create or replace function public.or_durum_ozeti() returns json
language sql stable set search_path = '' as $$
  select coalesce(json_object_agg(durum, n), '{}'::json)
    from (select durum, count(*) n from public.leads group by durum) t;
$$;

-- Gönderim hakkını tek işlemde ayırır: kota, kara liste ve tekrar kontrolü burada yapılır.
-- Kilit sayesinde iki sekmeden aynı anda basılsa da kota aşılamaz.
create or replace function public.or_gonderim_ayir(
  p_lead uuid, p_ozet text, p_mod text, p_metin text, p_iys boolean, p_gonderen uuid
) returns bigint
language plpgsql set search_path = '' as $$
declare l public.leads; k integer; v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('outreach-gonderim'));
  select * into l from public.leads where id = p_lead for update;
  if not found then raise exception 'İşletme bulunamadı'; end if;
  if l.durum = 'ret' then raise exception 'Bu işletme kara listede; mesaj gönderilemez'; end if;
  if l.gonderildi_at is not null then raise exception 'Bu işletmeye daha önce mesaj gönderildi'; end if;
  if l.durum <> 'onay_bekliyor' then raise exception 'Bu işletme onay sırasında değil'; end if;
  if p_ozet is null then raise exception 'Telefon numarası yok'; end if;
  if exists (select 1 from public.leads x where x.telefon_ozet = p_ozet and x.id <> p_lead) then
    raise exception 'Bu numara listede başka bir işletmede kayıtlı'; end if;
  select gunluk_kota into k from public.settings where id = 1;
  if public.or_bugun_gonderilen() >= k then raise exception 'Günlük kota doldu (% / %)', k, k; end if;

  insert into public.message_logs (lead_id, mod, metin, durum, gonderen)
  values (p_lead, p_mod, p_metin, case when p_mod = 'wa_link' then 'gonderildi' else 'sirada' end, p_gonderen)
  returning id into v_id;
  update public.leads set durum = 'gonderildi', gonderildi_at = now(), telefon_ozet = p_ozet,
         iys_kontrol_at = case when p_iys then now() else iys_kontrol_at end
   where id = p_lead;
  return v_id;
end $$;

-- "Göndermedim" / API hatası: hakkı geri verir. Yalnızca henüz yanıt işlenmemiş gönderimde.
create or replace function public.or_gonderim_geri(p_log bigint, p_hata text) returns void
language plpgsql set search_path = '' as $$
declare g public.message_logs;
begin
  select * into g from public.message_logs where id = p_log for update;
  if not found or g.durum = 'hata' then return; end if;
  if not exists (select 1 from public.leads where id = g.lead_id and durum = 'gonderildi') then
    raise exception 'Bu gönderimin yanıtı işlenmiş; geri alınamaz'; end if;
  update public.message_logs set durum = 'hata', hata = p_hata where id = p_log;
  update public.leads set durum = 'onay_bekliyor', gonderildi_at = null
   where id = g.lead_id and durum = 'gonderildi';
end $$;

-- ---------------------------------------------------------------- yetkiler
alter table public.campaigns    enable row level security;   -- kural yok: tarayıcıdan erişilemez
alter table public.leads        enable row level security;
alter table public.message_logs enable row level security;
alter table public.settings     enable row level security;
revoke all on public.campaigns, public.leads, public.message_logs, public.settings from anon, authenticated;
grant all on public.campaigns, public.leads, public.message_logs, public.settings to service_role;

revoke all on function public.or_bugun_gonderilen() from public, anon, authenticated;
revoke all on function public.or_durum_ozeti() from public, anon, authenticated;
grant execute on function public.or_durum_ozeti() to service_role;
revoke all on function public.or_gonderim_ayir(uuid,text,text,text,boolean,uuid) from public, anon, authenticated;
revoke all on function public.or_gonderim_geri(bigint,text) from public, anon, authenticated;
grant execute on function public.or_bugun_gonderilen() to service_role;
grant execute on function public.or_gonderim_ayir(uuid,text,text,text,boolean,uuid) to service_role;
grant execute on function public.or_gonderim_geri(bigint,text) to service_role;
