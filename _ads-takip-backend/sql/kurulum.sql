-- TEK SEFERLİK KURULUM: bu dosyanın TAMAMINI Supabase > SQL Editor'a yapıştırıp Run'a basın.
-- (schema.sql + cron.sql birleşimidir; tekrar çalıştırmak zarar vermez.)

-- =====================================================================
--  Web Portal Faaliyetleri — Ads Sahte Tıklama Engelleme ve Takip Paneli
--  Veritabanı şeması (Supabase / PostgreSQL 15+)
--
--  Kurulum: Supabase > SQL Editor > bu dosyanın tamamını yapıştır > Run.
--  Dosya tekrar çalıştırılabilir (idempotent) yazılmıştır.
--
--  Erişim modeli
--   * Tarayıcı (panel)  : Supabase Auth ile giriş yapar, yalnızca OKUR (RLS).
--                          Tek istisna: ajans admini protection_rules günceller.
--   * Edge Function     : service_role anahtarıyla yazar (RLS'i aşar).
--   * OAuth token ve şifreli IP sütunları tarayıcıya HİÇ açılmaz
--     (sütun bazlı yetki ile).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1) users — ajans admini ve müşteri profilleri (auth.users ile 1:1)
-- ---------------------------------------------------------------------
create table if not exists public.users (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null unique,
  full_name   text,
  company     text,
  role        text not null default 'client'
              check (role in ('agency_admin', 'client')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2) ads_accounts — bağlı Google Ads hesapları ve OAuth bilgileri
-- ---------------------------------------------------------------------
create table if not exists public.ads_accounts (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references public.users(id) on delete cascade,
  name                    text not null,                       -- panelde görünen ad
  website                 text,
  customer_id             text not null unique                 -- XXX-XXX-XXXX
                          check (customer_id ~ '^[0-9]{3}-[0-9]{3}-[0-9]{4}$'),
  login_customer_id       text                                 -- ajans MCC kimliği (opsiyonel)
                          check (login_customer_id is null
                                 or login_customer_id ~ '^[0-9]{3}-[0-9]{3}-[0-9]{4}$'),
  site_key                text not null unique
                          default encode(gen_random_bytes(12), 'hex'),
  protection_enabled      boolean not null default true,

  -- Google Ads API bağlantısı
  api_status              text not null default 'pending'
                          check (api_status in ('pending', 'connected', 'error')),
  api_status_detail       text,
  api_checked_at          timestamptz,
  oauth_refresh_token_enc text,                                -- AES-GCM ile şifreli; tarayıcıya kapalı
  oauth_email             text,
  oauth_connected_at      timestamptz,

  -- API'nin Google Ads'ten çektiği önbellek
  campaigns               jsonb not null default '[]'::jsonb,  -- [{id, name}]
  avg_cpc                 numeric(12,2) not null default 0,    -- tahmini bütçe hesabı için
  avg_cpc_manual          boolean not null default false,      -- true ise API ile ezilmez
  currency                text not null default 'TRY',

  last_hit_at             timestamptz,                         -- takip kodu doğrulaması
  script_synced_at        timestamptz,                         -- Google Ads betiğinin son eşitlemesi
  created_at              timestamptz not null default now()
);
create index if not exists ads_accounts_user_idx on public.ads_accounts (user_id);

-- ---------------------------------------------------------------------
-- 3) protection_rules — hesap başına otomatik engelleme kuralları
--    *_action: 'off' (kapalı) | 'flag' (şüpheli işaretle, 40 puan)
--              | 'block' (engelle, 100 puan)
-- ---------------------------------------------------------------------
create table if not exists public.protection_rules (
  account_id            uuid primary key references public.ads_accounts(id) on delete cascade,

  auto_block_enabled    boolean not null default true,   -- kapalıysa yalnızca işaretler
  block_threshold       int not null default 70 check (block_threshold between 40 and 100),

  -- Kural 1: aynı IP'den X dakikada Y'den fazla tıklama
  freq_action           text not null default 'block' check (freq_action in ('off','flag','block')),
  freq_window_minutes   int  not null default 10 check (freq_window_minutes between 1 and 1440),
  freq_max_clicks       int  not null default 3  check (freq_max_clicks between 1 and 100),

  -- Kural 2: VPN / proxy / veri merkezi IP'si
  vpn_action            text not null default 'flag' check (vpn_action in ('off','flag','block')),

  -- Kural 3: bot User-Agent / otomasyon sinyali
  bot_action            text not null default 'block' check (bot_action in ('off','flag','block')),

  -- Kural 4: hemen çıkma (0-N sn) tekrarı
  bounce_action         text not null default 'flag' check (bounce_action in ('off','flag','block')),
  bounce_max_seconds    int  not null default 2 check (bounce_max_seconds between 0 and 30),
  bounce_repeat_count   int  not null default 2 check (bounce_repeat_count between 1 and 50),

  -- Engelleme davranışı
  block_scope           text not null default 'campaign' check (block_scope in ('campaign','account')),
  block_duration_days   int  not null default 0 check (block_duration_days between 0 and 365), -- 0 = süresiz
  max_ips_per_campaign  int  not null default 500 check (max_ips_per_campaign between 10 and 500),
  ipv6_block_prefix64   boolean not null default true,   -- IPv6'da /64 bloğu engelle
  ip_whitelist          text[] not null default '{}',    -- asla engellenmeyecek IP / CIDR

  -- KVKK / gizlilik
  ip_masking            boolean not null default false,  -- loglarda IP'yi maskele
  log_retention_days    int not null default 90 check (log_retention_days between 7 and 730),
  log_non_ad_visits     boolean not null default false,  -- gclid'siz ziyaretleri de kaydet

  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4) click_logs — tıklama kayıtları
-- ---------------------------------------------------------------------
create table if not exists public.click_logs (
  id            bigint generated always as identity primary key,
  account_id    uuid not null references public.ads_accounts(id) on delete cascade,
  created_at    timestamptz not null default now(),

  ip            text not null,          -- tam IP ya da maskeli (85.105.12.xxx)
  ip_hash       text not null,          -- HMAC; sayım ve eşleştirme bunun üzerinden
  ip_enc        text,                   -- maskeleme açıkken şifreli tam IP; tarayıcıya kapalı
  ip_masked     boolean not null default false,

  gclid         text,
  click_id_type text check (click_id_type in ('gclid','gbraid','wbraid')),
  gclid_status  text not null default 'none'
                check (gclid_status in ('new','duplicate','none')),
  campaign_id   text,
  campaign_name text,
  ad_group_id   text,
  keyword       text,
  landing_url   text,
  referrer      text,

  user_agent    text,
  device        text,
  browser       text,
  os            text,
  country       text,
  asn           int,
  as_org        text,

  dwell_ms      int,                    -- sayfada kalma süresi (leave olayıyla dolar)
  interactions  int,
  is_bounce     boolean,

  click_count   int not null default 1, -- kural penceresinde bu IP'den gelen tıklama sayısı
  risk_score    int not null default 0 check (risk_score between 0 and 100),
  risk_reasons  text[] not null default '{}',
  status        text not null default 'clean'
                check (status in ('clean','suspicious','blocked'))
);
create index if not exists click_logs_account_time_idx on public.click_logs (account_id, created_at desc);
create index if not exists click_logs_ip_idx           on public.click_logs (account_id, ip_hash, created_at desc);
create index if not exists click_logs_gclid_idx        on public.click_logs (account_id, gclid) where gclid is not null;
create index if not exists click_logs_time_idx         on public.click_logs (created_at);

-- ---------------------------------------------------------------------
-- 5) blocked_ips — Google Ads'te hariç tutulan IP'ler (kampanya başına 1 satır)
--    status: pending  = Google Ads'e gönderilmeyi bekliyor
--            active   = Google Ads'te hariç tutuldu
--            failed   = API hatası (cron tekrar dener)
--            removing = engel kaldırıldı, betik Google Ads'ten çıkaracak
--            removed  = elle kaldırıldı      rotated = 500 limiti için FIFO ile çıkarıldı
--            expired  = engel süresi doldu
--    campaign_id = '*' : kampanya listesi henüz bilinmiyor, API sonra açar
-- ---------------------------------------------------------------------
create table if not exists public.blocked_ips (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null references public.ads_accounts(id) on delete cascade,
  ip                 text not null,            -- Google Ads'e gönderilen IP veya CIDR
  ip_hash            text not null,
  campaign_id        text not null default '*',
  campaign_name      text,
  criterion_resource text,                     -- customers/…/campaignCriteria/…~…
  source             text not null default 'auto' check (source in ('auto','manual')),
  reason             text,
  risk_score         int,
  status             text not null default 'pending'
                     check (status in ('pending','active','failed','removing','removed','rotated','expired')),
  error              text,
  attempts           int not null default 0,
  created_by         uuid references public.users(id) on delete set null,
  blocked_at         timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),  -- FIFO sırası: en eski/pasif önce çıkar
  expires_at         timestamptz,
  removed_at         timestamptz
);
-- Aynı IP aynı kampanyada yalnızca bir kez "canlı" olabilir
create unique index if not exists blocked_ips_live_uniq
  on public.blocked_ips (account_id, campaign_id, ip)
  where status in ('pending','active','failed');
create index if not exists blocked_ips_account_idx on public.blocked_ips (account_id, status);
create index if not exists blocked_ips_fifo_idx    on public.blocked_ips (account_id, campaign_id, last_seen_at)
  where status = 'active';
create index if not exists blocked_ips_hash_idx    on public.blocked_ips (account_id, ip_hash);

-- ---------------------------------------------------------------------
-- 6) wpf_settings — sunucu içi ayarlar (tarayıcıya tamamen kapalı)
--    cron_key: zamanlanmış işin API'yi çağırırken kullandığı anahtar
--    app_secret: OAuth belirteçlerini ve maskeli IP'leri şifreleyen anahtar
--    script_key: Google Ads betiğinin API'ye kendini tanıttığı anahtar
-- ---------------------------------------------------------------------
create table if not exists public.wpf_settings (
  key   text primary key,
  value text not null
);
insert into public.wpf_settings (key, value)
values ('cron_key',   encode(gen_random_bytes(24), 'hex')),
       ('script_key', encode(gen_random_bytes(24), 'hex')),
       ('app_secret', encode(gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- Sonradan eklenen alanlar (eski kurulumlar için; yeniden çalıştırmak zararsızdır)
alter table public.ads_accounts add column if not exists script_synced_at timestamptz;
alter table public.blocked_ips drop constraint if exists blocked_ips_status_check;
alter table public.blocked_ips add constraint blocked_ips_status_check
  check (status in ('pending','active','failed','removing','removed','rotated','expired'));

-- =====================================================================
--  Tetikleyiciler
-- =====================================================================

-- Yeni hesap açılınca varsayılan kural satırı oluştur
create or replace function public.wpf_account_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.protection_rules (account_id) values (new.id)
  on conflict (account_id) do nothing;
  return new;
end $$;

drop trigger if exists ads_accounts_defaults on public.ads_accounts;
create trigger ads_accounts_defaults after insert on public.ads_accounts
  for each row execute function public.wpf_account_defaults();

create or replace function public.wpf_touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists protection_rules_touch on public.protection_rules;
create trigger protection_rules_touch before update on public.protection_rules
  for each row execute function public.wpf_touch_updated_at();

-- =====================================================================
--  Yardımcı fonksiyonlar
-- =====================================================================

-- Oturumdaki kullanıcı aktif ajans admini mi?
create or replace function public.wpf_is_agency() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users
                 where id = auth.uid() and role = 'agency_admin' and is_active);
$$;

-- Oturumdaki kullanıcı bu hesabı görebilir mi?
create or replace function public.wpf_can_see_account(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.wpf_is_agency() or exists (
    select 1 from public.ads_accounts a
    join public.users u on u.id = a.user_id
    where a.id = p_account and a.user_id = auth.uid() and u.is_active);
$$;

-- API: tıklama puanlanmadan önce IP'nin geçmişini tek sorguda getirir
create or replace function public.wpf_click_context(
  p_account uuid, p_ip_hash text, p_gclid text,
  p_window_minutes int, p_bounce_seconds int
) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'dup_gclid', p_gclid is not null and exists (
        select 1 from public.click_logs
        where account_id = p_account and gclid = p_gclid),
    'clicks_in_window', (
        select count(*) from public.click_logs
        where account_id = p_account and ip_hash = p_ip_hash
          and gclid_status = 'new'
          and created_at >= now() - make_interval(mins => p_window_minutes)),
    'bounces_24h', (
        select count(*) from public.click_logs
        where account_id = p_account and ip_hash = p_ip_hash
          and gclid_status = 'new' and dwell_ms is not null
          and dwell_ms <= p_bounce_seconds * 1000 and coalesce(interactions, 0) = 0
          and created_at >= now() - interval '24 hours'),
    'blocked', exists (
        select 1 from public.blocked_ips
        where account_id = p_account and ip_hash = p_ip_hash
          and status in ('pending','active','failed'))
  );
$$;

-- Panel: özet kartları (RLS ile; kullanıcı yalnızca görebildiği hesapları sayar)
--   kurtarılan tahmini bütçe = engellenen IP'lerin tespit edilen şüpheli
--   tıklama sayısı × hesabın ortalama TBM'si
create or replace function public.wpf_dashboard_stats(
  p_account uuid default null,
  p_from timestamptz default now() - interval '7 days'
) returns jsonb
language sql stable security invoker set search_path = public as $$
  with c as (
    select l.account_id, l.ip_hash, l.status, l.gclid_status, a.avg_cpc
    from public.click_logs l
    join public.ads_accounts a on a.id = l.account_id
    where l.created_at >= p_from
      and (p_account is null or l.account_id = p_account)
  ), b as (
    select distinct account_id, ip_hash
    from public.blocked_ips
    where status in ('pending','active','failed')
      and (p_account is null or account_id = p_account)
  )
  select jsonb_build_object(
    'total_clicks',      (select count(*) from c where gclid_status <> 'duplicate'),
    'suspicious_clicks', (select count(*) from c where status in ('suspicious','blocked')),
    'blocked_ips',       (select count(*) from b),
    'saved_budget',      (select coalesce(sum(c.avg_cpc), 0)
                          from c join b using (account_id, ip_hash)
                          where c.status in ('suspicious','blocked')
                            and c.gclid_status = 'new')
  );
$$;

-- Zamanlanmış iş: saklama süresi dolan logları siler (KVKK)
create or replace function public.wpf_purge_old_logs() returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  delete from public.click_logs l
  using public.protection_rules r
  where r.account_id = l.account_id
    and l.created_at < now() - make_interval(days => r.log_retention_days);
  get diagnostics n = row_count;

  -- Kapanmış (kaldırılmış/döndürülmüş) engel kayıtları 1 yıl sonra silinir
  delete from public.blocked_ips
  where status in ('removed','rotated','expired')
    and removed_at < now() - interval '365 days';
  return n;
end $$;

-- =====================================================================
--  Yetkiler ve satır düzeyi güvenlik (RLS)
-- =====================================================================
alter table public.users            enable row level security;
alter table public.ads_accounts     enable row level security;
alter table public.protection_rules enable row level security;
alter table public.click_logs       enable row level security;
alter table public.blocked_ips      enable row level security;
alter table public.wpf_settings     enable row level security;  -- kural yok: yalnızca service_role okur

-- Supabase varsayılan olarak anon/authenticated rollerine geniş yetki verir; kapat.
revoke all on public.users, public.ads_accounts, public.protection_rules,
              public.click_logs, public.blocked_ips, public.wpf_settings
  from anon, authenticated;

-- API işlevi (service_role) tüm tablolara erişir. Yeni Supabase projelerinde bu yetki
-- kendiliğinden verilmediği için açıkça tanımlanır.
grant usage on schema public to authenticated, service_role;
grant all on public.users, public.ads_accounts, public.protection_rules,
             public.click_logs, public.blocked_ips, public.wpf_settings to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select on public.users, public.protection_rules, public.blocked_ips to authenticated;
grant update on public.protection_rules to authenticated;

-- ads_accounts: oauth_refresh_token_enc HARİÇ sütunlar
grant select (id, user_id, name, website, customer_id, login_customer_id, site_key,
              protection_enabled, api_status, api_status_detail, api_checked_at,
              oauth_email, oauth_connected_at, campaigns, avg_cpc, avg_cpc_manual,
              currency, last_hit_at, script_synced_at, created_at)
  on public.ads_accounts to authenticated;

-- click_logs: ip_enc HARİÇ sütunlar
grant select (id, account_id, created_at, ip, ip_hash, ip_masked, gclid, click_id_type,
              gclid_status, campaign_id, campaign_name, ad_group_id, keyword, landing_url,
              referrer, user_agent, device, browser, os, country, asn, as_org, dwell_ms,
              interactions, is_bounce, click_count, risk_score, risk_reasons, status)
  on public.click_logs to authenticated;

drop policy if exists users_select on public.users;
create policy users_select on public.users for select to authenticated
  using (id = auth.uid() or public.wpf_is_agency());

drop policy if exists ads_accounts_select on public.ads_accounts;
create policy ads_accounts_select on public.ads_accounts for select to authenticated
  using (public.wpf_can_see_account(id));

drop policy if exists rules_select on public.protection_rules;
create policy rules_select on public.protection_rules for select to authenticated
  using (public.wpf_can_see_account(account_id));

drop policy if exists rules_update on public.protection_rules;
create policy rules_update on public.protection_rules for update to authenticated
  using (public.wpf_is_agency()) with check (public.wpf_is_agency());

drop policy if exists click_logs_select on public.click_logs;
create policy click_logs_select on public.click_logs for select to authenticated
  using (public.wpf_can_see_account(account_id));

drop policy if exists blocked_ips_select on public.blocked_ips;
create policy blocked_ips_select on public.blocked_ips for select to authenticated
  using (public.wpf_can_see_account(account_id));

-- Fonksiyon yetkileri
revoke execute on function public.wpf_click_context(uuid, text, text, int, int) from public, anon, authenticated;
revoke execute on function public.wpf_purge_old_logs() from public, anon, authenticated;
revoke execute on function public.wpf_dashboard_stats(uuid, timestamptz) from public, anon;
grant  execute on function public.wpf_click_context(uuid, text, text, int, int) to service_role;
grant  execute on function public.wpf_purge_old_logs() to service_role;
grant  execute on function public.wpf_dashboard_stats(uuid, timestamptz) to authenticated, service_role;
revoke execute on function public.wpf_is_agency(), public.wpf_can_see_account(uuid),
                           public.wpf_account_defaults(), public.wpf_touch_updated_at() from public, anon, authenticated;
grant  execute on function public.wpf_is_agency(), public.wpf_can_see_account(uuid) to authenticated, service_role;

-- Canlı akış: panel yeni tıklamaları anında görsün (Supabase Realtime)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.click_logs;  exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.blocked_ips; exception when duplicate_object then null; end;
  end if;
end $$;

-- =====================================================================
--  İLK AJANS ADMİNİ
--  1) Supabase > Authentication > Users > "Add user" ile kendi e-postanızı ekleyin.
--  2) Aşağıdaki satırı kendi e-postanızla çalıştırın:
--
--  insert into public.users (id, email, full_name, role)
--  select id, email, 'Ajans Yöneticisi', 'agency_admin'
--  from auth.users where email = 'siz@ornek.com'
--  on conflict (id) do update set role = 'agency_admin';
-- =====================================================================


-- =====================================================================
--  Zamanlanmış işler (schema.sql'den SONRA, bir kez çalıştırılır)
--
--  Proje adresi bu kuruluma göre doldurulmuştur. İşler yeniden çalıştırılabilir
--  (aynı adlı iş varsa güncellenir).
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Her dakika: bekleyen IP engellerini Google Ads'e yazar, süresi dolanları kaldırır
select cron.schedule('wpf-ads-kuyruk', '* * * * *', $$
  select net.http_post(
    url     := 'https://uabeahpwhlujxzrsfgfq.supabase.co/functions/v1/ads-takip/api/cron',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-key', (select value from public.wpf_settings where key = 'cron_key')),
    body    := '{}'::jsonb
  );
$$);

-- Her gece 03:30 (TSİ): saklama süresi dolan tıklama kayıtlarını siler (KVKK)
select cron.schedule('wpf-ads-temizlik', '30 0 * * *', $$ select public.wpf_purge_old_logs(); $$);
