-- Google Ads'in saydığı tıklamalar ile siteye ulaşanların karşılaştırılması.
-- Veriyi Google Ads betiği saatte bir gönderir (/api/script/clicks).
alter table public.click_logs add column if not exists google_city text;
grant select (google_city) on public.click_logs to authenticated;

create table if not exists public.google_daily (
  account_id uuid not null references public.ads_accounts(id) on delete cascade,
  day date not null,
  clicks int not null default 0,
  cost numeric not null default 0,
  invalid_clicks int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (account_id, day)
);
create table if not exists public.google_clicks (
  account_id uuid not null references public.ads_accounts(id) on delete cascade,
  gclid text not null,
  click_type text not null default 'UNKNOWN',
  day date not null,
  campaign_id text, city text, keyword text, device text,
  clicks int not null default 1,
  primary key (account_id, gclid, click_type)
);
create index if not exists google_clicks_day on public.google_clicks (account_id, day);
create index if not exists click_logs_account_gclid on public.click_logs (account_id, gclid);

alter table public.google_daily enable row level security;
alter table public.google_clicks enable row level security;
revoke all on public.google_daily, public.google_clicks from anon, authenticated;
grant select on public.google_daily, public.google_clicks to authenticated;
grant all on public.google_daily, public.google_clicks to service_role;
drop policy if exists google_daily_select on public.google_daily;
create policy google_daily_select on public.google_daily for select to authenticated using (public.wpf_can_see_account(account_id));
drop policy if exists google_clicks_select on public.google_clicks;
create policy google_clicks_select on public.google_clicks for select to authenticated using (public.wpf_can_see_account(account_id));

-- Betikten gelen veriyi yazar; şehir ve anahtar kelimeyi eşleşen ziyaret kaydına işler
create or replace function public.wpf_google_ingest(p_account uuid, p_daily jsonb, p_clicks jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into google_daily (account_id, day, clicks, cost, invalid_clicks, updated_at)
  select p_account, d.day, coalesce(d.clicks,0), coalesce(d.cost,0), coalesce(d.invalid_clicks,0), now()
  from jsonb_to_recordset(p_daily) as d(day date, clicks int, cost numeric, invalid_clicks int)
  on conflict (account_id, day) do update set clicks = excluded.clicks, cost = excluded.cost,
    invalid_clicks = excluded.invalid_clicks, updated_at = now();

  insert into google_clicks (account_id, gclid, click_type, day, campaign_id, city, keyword, device, clicks)
  select distinct on (c.gclid, coalesce(c.click_type,'UNKNOWN')) p_account, c.gclid, coalesce(c.click_type,'UNKNOWN'),
         c.day, c.campaign_id, c.city, c.keyword, c.device, coalesce(c.clicks,1)
  from jsonb_to_recordset(p_clicks) as c(gclid text, click_type text, day date, campaign_id text, city text, keyword text, device text, clicks int)
  where c.gclid <> ''
  on conflict (account_id, gclid, click_type) do update set day = excluded.day, campaign_id = excluded.campaign_id,
    city = excluded.city, keyword = excluded.keyword, device = excluded.device, clicks = excluded.clicks;

  update click_logs l set google_city = g.city, keyword = coalesce(l.keyword, g.keyword)
  from google_clicks g
  where l.account_id = p_account and g.account_id = p_account and g.gclid = l.gclid
    and g.day >= current_date - 16 and g.city is not null and l.google_city is distinct from g.city;

  delete from google_clicks where account_id = p_account and day < current_date - 90;
end $$;
revoke execute on function public.wpf_google_ingest(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.wpf_google_ingest(uuid, jsonb, jsonb) to service_role;

-- Panel: Google'ın saydığı / siteye ulaşan / ulaşmayan. Yalnızca Google verisi gelen günler karşılaştırılır.
create or replace function public.wpf_google_compare(p_account uuid default null, p_from timestamptz default now() - interval '7 days')
returns jsonb language sql stable security invoker set search_path = public as $$
  with d as (
    select * from google_daily
    where day >= (p_from at time zone 'Europe/Istanbul')::date and (p_account is null or account_id = p_account)
  ), t as (
    select count(*) n, count(*) filter (where l.click_id_type in ('gbraid','wbraid')) ios
    from click_logs l join d on d.account_id = l.account_id and d.day = (l.created_at at time zone 'Europe/Istanbul')::date
    where l.gclid_status = 'new'
  ), g as (
    select c.*, exists (select 1 from click_logs l where l.account_id = c.account_id and l.gclid = c.gclid) reached
    from google_clicks c join d on d.account_id = c.account_id and d.day = c.day
  )
  select jsonb_build_object(
    'clicks', coalesce((select sum(clicks) from d), 0),
    'cost', coalesce((select sum(cost) from d), 0),
    'invalid', coalesce((select sum(invalid_clicks) from d), 0),
    'updated_at', (select max(updated_at) from d),
    'reached', (select n from t),
    'ios_unmatched', (select ios from t),
    'types', coalesce((select jsonb_agg(x order by x.clicks desc) from (
       select click_type, sum(clicks)::int clicks, coalesce(sum(clicks) filter (where reached), 0)::int reached from g group by 1) x), '[]'),
    'cities', coalesce((select jsonb_agg(x order by x.clicks desc) from (
       select coalesce(city, 'Bilinmiyor') city, sum(clicks)::int clicks, coalesce(sum(clicks) filter (where reached), 0)::int reached
       from g group by 1 order by 2 desc limit 12) x), '[]'),
    'missing', coalesce((select jsonb_agg(x) from (
       select account_id, day, campaign_id, click_type, city, keyword, device from g
       where not reached order by day desc limit 60) x), '[]')
  );
$$;
revoke execute on function public.wpf_google_compare(uuid, timestamptz) from public, anon;
grant execute on function public.wpf_google_compare(uuid, timestamptz) to authenticated, service_role;

-- Özet kartı: elle engellenenler ile sistemin kendi şüphelendikleri ayrı görünsün
create or replace function public.wpf_dashboard_stats(p_account uuid default null, p_from timestamptz default now() - interval '7 days')
returns jsonb language sql stable security invoker set search_path = public as $$
  with c as (
    select l.account_id, l.ip_hash, l.status, l.gclid_status, l.risk_score, a.avg_cpc
    from public.click_logs l join public.ads_accounts a on a.id = l.account_id
    where l.created_at >= p_from and (p_account is null or l.account_id = p_account)
  ), b as (
    select distinct account_id, ip_hash from public.blocked_ips
    where status in ('pending','active','failed') and (p_account is null or account_id = p_account)
  )
  select jsonb_build_object(
    'total_clicks',      (select count(*) from c where gclid_status <> 'duplicate'),
    'suspicious_clicks', (select count(*) from c where status in ('suspicious','blocked')),
    'rule_clicks',       (select count(*) from c where status in ('suspicious','blocked') and risk_score >= 40),
    'blocked_ips',       (select count(*) from b),
    'saved_budget',      (select coalesce(sum(c.avg_cpc), 0) from c join b using (account_id, ip_hash)
                          where c.status in ('suspicious','blocked') and c.gclid_status = 'new')
  );
$$;
