-- =====================================================================
--  Zamanlanmış işler (schema.sql'den SONRA, bir kez çalıştırılır)
--
--  PROJE_KODU yazan yeri kendi proje kodunuzla değiştirin
--  (Project URL'deki https://XXXXXXXX.supabase.co içindeki XXXXXXXX).
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Her dakika: bekleyen IP engellerini Google Ads'e yazar, süresi dolanları kaldırır
select cron.schedule('wpf-ads-kuyruk', '* * * * *', $$
  select net.http_post(
    url     := 'https://PROJE_KODU.supabase.co/functions/v1/ads-takip/api/cron',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-key', (select value from public.wpf_settings where key = 'cron_key')),
    body    := '{}'::jsonb
  );
$$);

-- Her gece 03:30 (TSİ): saklama süresi dolan tıklama kayıtlarını siler (KVKK)
select cron.schedule('wpf-ads-temizlik', '30 0 * * *', $$ select public.wpf_purge_old_logs(); $$);
