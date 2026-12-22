-- =====================================================================
--  Sosyal Medya Paneli — tablolar, RLS kuralları, depolama, zamanlanmış iş
--  Ads Takip şemasından SONRA çalıştırılır (public.users ve wpf_is_agency() oradan gelir).
--  Yeniden çalıştırılabilir.
-- =====================================================================

-- ---------------------------------------------------------------- bağlı hesaplar
create table if not exists public.sm_accounts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users(id) on delete cascade,
  platform      text not null check (platform in ('instagram','facebook','youtube','tiktok','linkedin')),
  external_id   text not null,
  parent_id     text,                       -- Instagram için bağlı Facebook sayfasının kimliği
  name          text not null,
  username      text,
  avatar_url    text,
  followers     integer,
  status        text not null default 'connected' check (status in ('connected','error','expired')),
  status_detail text,
  connected_at  timestamptz not null default now(),
  synced_at     timestamptz,
  unique (platform, external_id)
);
create index if not exists sm_accounts_user_idx on public.sm_accounts (user_id);

-- Erişim belirteçleri: ayrı tabloda, kuralsız RLS (yalnızca sunucu işlevi okur)
create table if not exists public.sm_account_tokens (
  account_id  uuid primary key references public.sm_accounts(id) on delete cascade,
  token_enc   text not null,
  refresh_enc text,
  expires_at  timestamptz,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- günlük ölçümler
create table if not exists public.sm_metrics_daily (
  account_id  uuid not null references public.sm_accounts(id) on delete cascade,
  day         date not null,
  followers   integer,
  reach       integer,       -- tekil görüntüleyen
  views       integer,       -- toplam görüntülenme
  engagement  integer,       -- beğeni + yorum + paylaşım + kaydetme
  likes       integer,
  comments    integer,
  shares      integer,
  saves       integer,
  new_follows integer,
  primary key (account_id, day)
);

-- ---------------------------------------------------------------- yayınlanmış içerikler
create table if not exists public.sm_media (
  id           bigint generated always as identity primary key,
  account_id   uuid not null references public.sm_accounts(id) on delete cascade,
  external_id  text not null,
  kind         text,
  caption      text,
  permalink    text,
  thumb_url    text,
  published_at timestamptz,
  likes        integer,
  comments     integer,
  shares       integer,
  saves        integer,
  reach        integer,
  views        integer,
  updated_at   timestamptz not null default now(),
  unique (account_id, external_id)
);
create index if not exists sm_media_account_time_idx on public.sm_media (account_id, published_at desc);

-- ---------------------------------------------------------------- gönderi takvimi
create table if not exists public.sm_posts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references public.users(id) on delete cascade,
  caption      text not null default '',
  media        jsonb not null default '[]'::jsonb,   -- [{url, path, type:'image'|'video', name}]
  scheduled_at timestamptz,
  status       text not null default 'draft'
               check (status in ('draft','scheduled','publishing','published','partial','failed')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists sm_posts_due_idx on public.sm_posts (status, scheduled_at);
create index if not exists sm_posts_user_idx on public.sm_posts (user_id, scheduled_at);

create table if not exists public.sm_post_targets (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.sm_posts(id) on delete cascade,
  account_id   uuid not null references public.sm_accounts(id) on delete cascade,
  format       text not null default 'post' check (format in ('post','reel','story')),
  status       text not null default 'pending' check (status in ('pending','processing','published','failed')),
  container_id text,
  external_id  text,
  permalink    text,
  error        text,
  attempts     integer not null default 0,
  locked_until timestamptz,
  published_at timestamptz,
  unique (post_id, account_id)
);
create index if not exists sm_post_targets_status_idx on public.sm_post_targets (status);

create or replace function public.sm_touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists sm_posts_touch on public.sm_posts;
create trigger sm_posts_touch before update on public.sm_posts
  for each row execute function public.sm_touch_updated_at();

-- ---------------------------------------------------------------- yetki yardımcıları
create or replace function public.sm_can_see_account(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.wpf_is_agency()
      or exists (select 1 from public.sm_accounts a where a.id = p_account and a.user_id = auth.uid());
$$;

create or replace function public.sm_can_edit_post(p_post uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sm_posts p
                 where p.id = p_post
                   and (p.user_id = auth.uid() or public.wpf_is_agency())
                   and p.status in ('draft','scheduled','failed','partial'));
$$;

revoke all on function public.sm_can_see_account(uuid) from public, anon;
revoke all on function public.sm_can_edit_post(uuid)  from public, anon;
grant execute on function public.sm_can_see_account(uuid) to authenticated, service_role;
grant execute on function public.sm_can_edit_post(uuid)  to authenticated, service_role;

-- ---------------------------------------------------------------- tablo yetkileri
-- Bu projede yeni tablolara API rolleri için yetki kendiliğinden verilmez; açıkça tanımlanır.
revoke all on public.sm_accounts, public.sm_account_tokens, public.sm_metrics_daily, public.sm_media, public.sm_posts, public.sm_post_targets from anon, authenticated;
grant all on public.sm_accounts, public.sm_account_tokens, public.sm_metrics_daily, public.sm_media, public.sm_posts, public.sm_post_targets to service_role;
grant select on public.sm_accounts, public.sm_metrics_daily, public.sm_media to authenticated;
grant select, insert, update, delete on public.sm_posts, public.sm_post_targets to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.sm_accounts       enable row level security;
alter table public.sm_account_tokens enable row level security;   -- kural yok: tarayıcıdan erişilemez
alter table public.sm_metrics_daily  enable row level security;
alter table public.sm_media          enable row level security;
alter table public.sm_posts          enable row level security;
alter table public.sm_post_targets   enable row level security;

-- Hesaplar, ölçümler, içerikler: yalnızca okuma (yazma sunucu işlevinde)
drop policy if exists sm_accounts_read on public.sm_accounts;
create policy sm_accounts_read on public.sm_accounts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.wpf_is_agency()));

drop policy if exists sm_metrics_read on public.sm_metrics_daily;
create policy sm_metrics_read on public.sm_metrics_daily for select to authenticated
  using ((select public.sm_can_see_account(account_id)));

drop policy if exists sm_media_read on public.sm_media;
create policy sm_media_read on public.sm_media for select to authenticated
  using ((select public.sm_can_see_account(account_id)));

-- Gönderiler: sahibi ya da ajans. Tarayıcı yalnızca taslak/planlı duruma yazabilir;
-- "yayınlandı" gibi sonuç durumlarını yalnızca sunucu işlevi yazar.
drop policy if exists sm_posts_read on public.sm_posts;
create policy sm_posts_read on public.sm_posts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.wpf_is_agency()));

drop policy if exists sm_posts_insert on public.sm_posts;
create policy sm_posts_insert on public.sm_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and status in ('draft','scheduled'));

drop policy if exists sm_posts_update on public.sm_posts;
create policy sm_posts_update on public.sm_posts for update to authenticated
  using ((user_id = (select auth.uid()) or (select public.wpf_is_agency()))
         and status in ('draft','scheduled','failed','partial'))
  with check ((user_id = (select auth.uid()) or (select public.wpf_is_agency()))
              and status in ('draft','scheduled'));

drop policy if exists sm_posts_delete on public.sm_posts;
create policy sm_posts_delete on public.sm_posts for delete to authenticated
  using ((user_id = (select auth.uid()) or (select public.wpf_is_agency())) and status <> 'publishing');

drop policy if exists sm_targets_read on public.sm_post_targets;
create policy sm_targets_read on public.sm_post_targets for select to authenticated
  using (exists (select 1 from public.sm_posts p where p.id = post_id
                 and (p.user_id = (select auth.uid()) or (select public.wpf_is_agency()))));

drop policy if exists sm_targets_insert on public.sm_post_targets;
create policy sm_targets_insert on public.sm_post_targets for insert to authenticated
  with check (status = 'pending' and container_id is null and external_id is null
              and public.sm_can_edit_post(post_id) and public.sm_can_see_account(account_id));

-- Yeniden deneme: başarısız hedef "bekliyor"a alınabilir; yayınlanmış hedefe dokunulamaz
drop policy if exists sm_targets_update on public.sm_post_targets;
create policy sm_targets_update on public.sm_post_targets for update to authenticated
  using (status in ('pending','failed') and public.sm_can_edit_post(post_id))
  with check (status = 'pending' and public.sm_can_see_account(account_id));

drop policy if exists sm_targets_delete on public.sm_post_targets;
create policy sm_targets_delete on public.sm_post_targets for delete to authenticated
  using (status in ('pending','failed') and public.sm_can_edit_post(post_id));

-- ---------------------------------------------------------------- görsel / video deposu
-- Herkese açık okunur (Instagram ve Facebook dosyayı bu adresten çeker); yükleme yalnızca oturumlu kullanıcı,
-- kendi klasörüne (<kullanıcı kimliği>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sosyal-medya', 'sosyal-medya', true, 52428800, array['image/jpeg','image/png','video/mp4','video/quicktime'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists sm_media_upload on storage.objects;
create policy sm_media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'sosyal-medya' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists sm_media_remove on storage.objects;
create policy sm_media_remove on storage.objects for delete to authenticated
  using (bucket_id = 'sosyal-medya' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists sm_media_own_read on storage.objects;
create policy sm_media_own_read on storage.objects for select to authenticated
  using (bucket_id = 'sosyal-medya' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- zamanlanmış iş
-- Her dakika: zamanı gelen gönderileri yayınlar; saat başı ölçümleri günceller.
-- (cron_key, Ads Takip kurulumunda wpf_settings tablosuna yazılan anahtardır.)
select cron.schedule('wpf-sm-kuyruk', '* * * * *', $$
  select net.http_post(
    url     := 'https://uabeahpwhlujxzrsfgfq.supabase.co/functions/v1/sosyal-medya/api/cron',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-key', (select value from public.wpf_settings where key = 'cron_key')),
    body    := '{}'::jsonb
  );
$$);
