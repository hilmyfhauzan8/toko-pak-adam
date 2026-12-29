-- =========================================================================
-- TOKO PAK ADAM — 0003: Fix Bonus Formula, Hide Laba View from Kasir,
--                       & Lock Kasir Edit/Delete to H-1 (Today & Yesterday)
-- =========================================================================

-- 1. Lock v_daily_profits to Owner only
create or replace view public.v_daily_profits
with (security_invoker = true) as
select
  tx_date as date,
  round(sum(final_total))::bigint as omzet,
  round(sum(case when item_name ilike 'Telur%' then net_profit else 0 end), 2) as laba_telur,
  round(sum(case when item_name ilike 'Tahu%' then net_profit else 0 end), 2) as laba_tahu,
  round(sum(net_profit), 2) as laba_total,
  sum(case when item_name ilike 'Telur%' then qty else 0 end)::bigint as telur_butir,
  sum(case when item_name ilike 'Tahu%' then qty else 0 end)::bigint as tahu_bks,
  count(*)::bigint as tx_count
from public.transactions
where category = 'Penjualan'
  and payment_status = 'paid'
  and public.is_store_owner()
group by tx_date
order by tx_date asc;

-- 2. Align v_customer_profiles bonus formula with app (300 btr Telur = 5 btr, 50 bks Tahu = 1 bks)
--    Single source of truth: subtract Bonus transaction cycles only (no double subtraction with customer_meta).
create or replace view public.v_customer_profiles
with (security_invoker = true) as
with base as (
  select
    lower(trim(customer_name)) as ckey,
    max(trim(customer_name)) as nama,
    count(distinct tx_date)::bigint as frekuensi_hari,
    sum(case when item_name ilike 'Telur%' then qty else 0 end)::bigint as total_telur,
    sum(case when item_name ilike 'Tahu%' then qty else 0 end)::bigint as total_tahu,
    round(sum(final_total))::bigint as total_omzet,
    round(sum(net_profit))::bigint as kontribusi_laba,
    max(tx_date) as terakhir_belanja
  from public.transactions
  where category = 'Penjualan'
    and payment_status = 'paid'
    and trim(customer_name) not in ('', '-')
  group by lower(trim(customer_name))
),
bonus_given as (
  select
    lower(trim(customer_name)) as ckey,
    count(*) filter (where item_name ilike 'Telur%')::bigint as cycles_bonus_telur,
    count(*) filter (where item_name ilike 'Tahu%')::bigint as cycles_bonus_tahu
  from public.transactions
  where category = 'Bonus'
    and trim(customer_name) not in ('', '-')
  group by lower(trim(customer_name))
)
select
  row_number() over (order by b.total_omzet desc, b.nama asc)::bigint as no,
  b.nama,
  b.frekuensi_hari,
  b.total_telur,
  b.total_tahu,
  b.total_omzet,
  b.kontribusi_laba,
  b.terakhir_belanja,
  case
    when b.total_omzet >= 2000000 then '👑 VIP / Grosir'
    when b.frekuensi_hari >= 5 then '⭐ Pelanggan Setia'
    when b.frekuensi_hari >= 2 then '🔄 Repeat'
    else '🌱 Baru'
  end as status_loyalitas,
  greatest(0, ((b.total_telur / 300) - coalesce(bg.cycles_bonus_telur, 0)) * 5)::bigint as hak_bonus_telur,
  greatest(0, (b.total_tahu / 50) - coalesce(bg.cycles_bonus_tahu, 0))::bigint as hak_bonus_tahu,
  coalesce(cm.whatsapp, '') as whatsapp,
  coalesce(cm.alias_note, '') as alias_note
from base b
left join bonus_given bg on bg.ckey = b.ckey
left join public.customer_meta cm on cm.customer_key = b.ckey
order by b.total_omzet desc, b.nama asc;

-- 3. Restrict Kasir UPDATE/DELETE on transactions to H-1 (today & yesterday, WITA / Asia/Makassar)
drop policy if exists "transactions_member_update" on public.transactions;
create policy "transactions_member_update"
  on public.transactions
  for update
  to authenticated
  using (
    public.is_store_owner()
    or (
      public.is_store_member()
      and tx_date >= ((now() at time zone 'Asia/Makassar')::date - 1)
    )
  )
  with check (
    public.is_store_owner()
    or (
      public.is_store_member()
      and tx_date >= ((now() at time zone 'Asia/Makassar')::date - 1)
    )
  );

drop policy if exists "transactions_member_delete" on public.transactions;
create policy "transactions_member_delete"
  on public.transactions
  for delete
  to authenticated
  using (
    public.is_store_owner()
    or (
      public.is_store_member()
      and tx_date >= ((now() at time zone 'Asia/Makassar')::date - 1)
    )
  );
