-- =========================================================================
-- TOKO PAK ADAM — Supabase PostgreSQL Initial Schema, RLS & Real-Time Views
-- =========================================================================

-- 1. Single-owner allowlist (denies random authenticated users & anon)
create table if not exists public.store_access (
  email text primary key,
  role text not null default 'owner',
  created_at timestamptz not null default now()
);

insert into public.store_access (email, role)
values ('hilmyfhauzan8@gmail.com', 'owner')
on conflict (email) do nothing;

alter table public.store_access enable row level security;

create policy "store_access_select_own"
  on public.store_access
  for select
  to authenticated
  using (lower(email) = lower(coalesce((select auth.jwt() ->> 'email'), '')));

create or replace function public.is_store_owner()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.store_access
    where lower(email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );
$$;

revoke execute on function public.is_store_owner() from anon, public;
grant execute on function public.is_store_owner() to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =========================================================================
-- CORE TABLES
-- =========================================================================

create table if not exists public.transactions (
  client_tx_id text primary key,
  tx_date date not null,
  category text not null default 'Penjualan' check (category in ('Penjualan', 'Pelunasan Utang', 'Bonus')),
  customer_name text not null default '-',
  item_name text not null,
  qty integer not null default 0,
  unit text not null default '',
  suggested_total numeric(14,2) not null default 0,
  final_total numeric(14,2) not null default 0,
  paid_amount numeric(14,2) not null default 0,
  remaining_debt numeric(14,2) not null default 0,
  payment_method text not null default 'Tunai',
  payment_status text not null default 'paid' check (payment_status in ('paid', 'pending_payment')),
  status_label text not null default '✅ Lunas',
  net_profit numeric(14,2) not null default 0,
  cost_per_unit numeric(14,4),
  sell_per_unit numeric(14,2),
  notes text not null default '',
  legacy_row_no integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_date on public.transactions (tx_date desc);
create index if not exists idx_transactions_cat_date on public.transactions (category, tx_date desc);
create index if not exists idx_transactions_customer on public.transactions (lower(customer_name));
create index if not exists idx_transactions_item on public.transactions (item_name);

create table if not exists public.price_history (
  client_price_id text primary key,
  effective_date date not null,
  sku text not null,
  satuan text not null default 'Rak',
  sell_per_rak numeric(14,2) not null default 0,
  sell_per_butir numeric(14,2) not null default 0,
  cost_per_rak numeric(14,2) not null default 0,
  cost_per_butir numeric(14,4) not null default 0,
  qty_rak numeric(10,2) not null default 0,
  nota text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_price_history_sku_date on public.price_history (sku, effective_date desc);

create table if not exists public.stock_logs (
  client_stock_id text primary key,
  stock_date date not null,
  item_name text not null,
  jenis text not null check (jenis in ('Telur', 'Tahu')),
  qty integer not null default 0,
  unit text not null,
  status text not null default 'Masuk' check (status in ('Masuk', 'Keluar')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_stock_logs_jenis_date on public.stock_logs (jenis, stock_date desc);
create index if not exists idx_stock_logs_item on public.stock_logs (item_name);

create table if not exists public.cashflow_logs (
  client_tx_id text primary key,
  expense_date date not null,
  category text not null,
  item text not null,
  tipe text not null default 'Keluar' check (tipe in ('Masuk', 'Keluar')),
  amount numeric(14,2) not null default 0,
  payment_method text not null default 'Tunai',
  note text not null default '',
  keterangan_sheet text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cashflow_logs_date on public.cashflow_logs (expense_date desc);
create index if not exists idx_cashflow_logs_cat on public.cashflow_logs (category);

create table if not exists public.setoran_tahu (
  client_setor_id text primary key,
  setor_date date not null,
  supplier_name text not null default 'Anny',
  tahu_dibawa integer not null default 0,
  tahu_pulang integer not null default 0,
  tahu_terjual integer not null default 0,
  kasir_terjual integer not null default 0,
  modal_kotor numeric(14,2) not null default 0,
  gaji_antar numeric(14,2) not null default 0,
  celengan numeric(14,2) not null default 0,
  total_setor numeric(14,2) not null default 0,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_setoran_date_sup on public.setoran_tahu (setor_date desc, supplier_name);

create table if not exists public.manual_debts (
  client_debt_id text primary key,
  debt_date date not null,
  customer_name text not null,
  detail text not null default 'Catatan utang manual',
  amount numeric(14,2) not null default 0,
  is_legacy boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_manual_debts_customer on public.manual_debts (lower(customer_name));
create index if not exists idx_manual_debts_date on public.manual_debts (debt_date desc);

create table if not exists public.customer_orders (
  id text primary key,
  customer_name text not null,
  pickup_date date,
  items_json jsonb not null default '[]'::jsonb,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_orders_status_date on public.customer_orders (status, pickup_date);

create table if not exists public.customer_aliases (
  lama text primary key,
  resmi text not null,
  catatan text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_meta (
  customer_key text primary key,
  nama text not null,
  whatsapp text not null default '',
  alias_note text not null default '',
  bonus_telur_given integer not null default 0,
  bonus_tahu_given integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.allocation_posts (
  id text primary key,
  name text not null,
  type text not null check (type in ('daily_target', 'percent_remainder')),
  amount numeric(14,2) not null default 0,
  active boolean not null default true,
  sort_order integer not null default 1,
  due_date date,
  note text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.daily_openings (
  opening_date date primary key,
  suppliers_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.allocation_posts (id, name, type, amount, active, sort_order, due_date, note) values
  ('pos-tagihan-rutin', 'Tagihan Rutin Bulanan', 'daily_target', 139000, true, 1, null, 'Total Rp4.168.890/bln (Rp138.963/hr): Bank BRI Rp3.080.000 (Tgl 24), Listrik Rp600.000 (Tgl 20), Wifi XL Satu Rp276.390 (Tgl 28), BPJS Rp142.500 (Tgl 01), Oli Motor Rp70.000 (Tgl 25).'),
  ('pos-pegadaian-1', 'Perpanjang Pegadaian Cincin 1 (3,4g)', 'daily_target', 33000, true, 2, '2027-01-07', 'Est. sewa modal Rp492.480'),
  ('pos-pegadaian-2', 'Tabungan Lunas Pegadaian Cincin 2 (4,97g)', 'daily_target', 67000, true, 3, '2027-04-23', 'Est. pelunasan Rp8.090.907'),
  ('pos-gaji-hilmy', 'Gaji Pribadi Hilmy', 'percent_remainder', 60, true, 4, null, '60% dari sisa laba setelah semua pos prioritas terpenuhi'),
  ('pos-cadangan-toko', 'Dana Cadangan & Modal Toko', 'percent_remainder', 40, true, 5, null, '40% dari sisa laba setelah semua pos prioritas terpenuhi')
on conflict (id) do nothing;

-- =========================================================================
-- UPDATED_AT TRIGGERS & OWNER-ONLY RLS
-- =========================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'transactions','price_history','stock_logs','cashflow_logs',
    'setoran_tahu','manual_debts','customer_orders','customer_aliases',
    'customer_meta','allocation_posts','daily_openings'
  ] loop
    execute format('create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('create policy %I on public.%I for select to authenticated using (public.is_store_owner())', t || '_owner_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_store_owner())', t || '_owner_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_store_owner()) with check (public.is_store_owner())', t || '_owner_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_store_owner())', t || '_owner_delete', t);
  end loop;
end $$;

-- =========================================================================
-- REAL-TIME SQL VIEWS (security_invoker = true)
-- =========================================================================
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
group by tx_date
order by tx_date asc;

create or replace view public.v_stock_summary
with (security_invoker = true) as
with items(item_name, jenis, unit, sort_order) as (
  values
    ('Telur (SK)', 'Telur', 'Butir', 1),
    ('Telur (K)', 'Telur', 'Butir', 2),
    ('Telur (S)', 'Telur', 'Butir', 3),
    ('Telur (B)', 'Telur', 'Butir', 4),
    ('Telur (P)', 'Telur', 'Butir', 5),
    ('Tahu Segitiga', 'Tahu', 'Bungkus', 6),
    ('Tahu Kotak', 'Tahu', 'Bungkus', 7),
    ('Tahu Gilingan', 'Tahu', 'Bungkus', 8)
),
log_agg as (
  select
    case
      when item_name in ('Tahu Segitiga', 'Tahu (K)', 'Tahu (B)') then 'Tahu Segitiga'
      when item_name in ('Tahu Kotak', 'Tahu (KO)') then 'Tahu Kotak'
      when item_name in ('Tahu Gilingan', 'Tahu (G)') then 'Tahu Gilingan'
      else item_name
    end as group_name,
    sum(case when status = 'Masuk' then qty else 0 end)::bigint as masuk,
    sum(case when status = 'Keluar' then qty else 0 end)::bigint as keluar_non_jual
  from public.stock_logs
  group by 1
),
sold_agg as (
  select
    case
      when item_name in ('Tahu (K)', 'Tahu (B)') then 'Tahu Segitiga'
      when item_name = 'Tahu (KO)' then 'Tahu Kotak'
      when item_name = 'Tahu (G)' then 'Tahu Gilingan'
      else item_name
    end as group_name,
    sum(qty)::bigint as terjual_kasir
  from public.transactions
  where category in ('Penjualan', 'Bonus')
    and payment_status = 'paid'
  group by 1
)
select
  i.item_name as name,
  i.jenis,
  i.unit,
  i.sort_order as "order",
  coalesce(l.masuk, 0)::bigint as masuk,
  coalesce(l.keluar_non_jual, 0)::bigint as keluar_non_jual,
  coalesce(s.terjual_kasir, 0)::bigint as terjual_kasir,
  (coalesce(l.masuk, 0) - coalesce(l.keluar_non_jual, 0) - coalesce(s.terjual_kasir, 0))::bigint as sisa
from items i
left join log_agg l on l.group_name = i.item_name
left join sold_agg s on s.group_name = i.item_name
order by i.sort_order asc;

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
    sum(case when item_name ilike 'Telur%' then qty else 0 end)::bigint as tx_bonus_telur,
    sum(case when item_name ilike 'Tahu%' then qty else 0 end)::bigint as tx_bonus_tahu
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
  greatest(0, (b.total_telur / 600) * 10 - coalesce(bg.tx_bonus_telur, 0) - coalesce(cm.bonus_telur_given, 0))::bigint as hak_bonus_telur,
  greatest(0, (b.total_tahu / 50) - coalesce(bg.tx_bonus_tahu, 0) - coalesce(cm.bonus_tahu_given, 0))::bigint as hak_bonus_tahu,
  coalesce(cm.whatsapp, '') as whatsapp,
  coalesce(cm.alias_note, '') as alias_note
from base b
left join bonus_given bg on bg.ckey = b.ckey
left join public.customer_meta cm on cm.customer_key = b.ckey
order by b.total_omzet desc, b.nama asc;

create or replace view public.v_customer_debts
with (security_invoker = true) as
with debt_entries as (
  select
    lower(trim(customer_name)) as ckey,
    max(trim(customer_name)) as nama,
    min(tx_date) as earliest_date,
    max(tx_date) as latest_date,
    string_agg(distinct item_name, ', ') as barang,
    sum(remaining_debt) as total_kredit,
    'Piutang Baru'::text as jenis
  from public.transactions
  where category = 'Penjualan'
    and payment_status = 'paid'
    and remaining_debt > 0
    and trim(customer_name) not in ('', '-')
  group by lower(trim(customer_name))
  union all
  select
    lower(trim(customer_name)) as ckey,
    max(trim(customer_name)) as nama,
    min(debt_date) as earliest_date,
    max(debt_date) as latest_date,
    string_agg(distinct detail, ', ') as barang,
    sum(amount) as total_kredit,
    case when bool_or(is_legacy) then 'Utang Lama' else 'Utang Manual' end as jenis
  from public.manual_debts
  where amount > 0
    and trim(customer_name) not in ('', '-')
  group by lower(trim(customer_name))
),
grouped_debts as (
  select
    ckey,
    max(nama) as nama,
    min(earliest_date) as tanggal,
    string_agg(distinct barang, ', ') as barang,
    sum(total_kredit) as kredit,
    string_agg(distinct jenis, ' + ') as jenis
  from debt_entries
  group by ckey
),
payments as (
  select
    lower(trim(customer_name)) as ckey,
    sum(paid_amount) as debit
  from public.transactions
  where category = 'Pelunasan Utang'
    and trim(customer_name) not in ('', '-')
  group by lower(trim(customer_name))
)
select
  gd.jenis,
  gd.tanggal,
  gd.nama,
  gd.barang,
  round(gd.kredit)::bigint as kredit,
  round(coalesce(p.debit, 0))::bigint as debit,
  round(gd.kredit - coalesce(p.debit, 0))::bigint as sisa,
  case when gd.kredit - coalesce(p.debit, 0) <= 0 then '✅ Lunas' else '⚠️ Belum Lunas' end as status
from grouped_debts gd
left join payments p on p.ckey = gd.ckey
where (gd.kredit - coalesce(p.debit, 0)) > 0
order by (gd.kredit - coalesce(p.debit, 0)) desc, gd.nama asc;

revoke all on public.v_daily_profits, public.v_stock_summary, public.v_customer_profiles, public.v_customer_debts from anon, public;
grant select on public.v_daily_profits, public.v_stock_summary, public.v_customer_profiles, public.v_customer_debts to authenticated;

alter publication supabase_realtime add table public.transactions;
alter publication supabase_realtime add table public.price_history;
alter publication supabase_realtime add table public.stock_logs;
alter publication supabase_realtime add table public.cashflow_logs;
alter publication supabase_realtime add table public.setoran_tahu;
alter publication supabase_realtime add table public.manual_debts;
alter publication supabase_realtime add table public.customer_orders;
alter publication supabase_realtime add table public.allocation_posts;
