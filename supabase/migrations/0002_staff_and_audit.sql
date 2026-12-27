-- =========================================================================
-- TOKO PAK ADAM — 0002: Multi-Role (Owner & Kasir) + Audit Trail
-- =========================================================================

alter table public.store_access
  add column if not exists display_name text not null default '',
  add column if not exists is_active boolean not null default true;

update public.store_access
set display_name = 'Hilmy',
    role = 'owner',
    is_active = true
where lower(email) = 'hilmyfhauzan8@gmail.com';

-- Helper functions: Owner (highest authority) vs Active Store Member (Owner or Kasir)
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
      and role = 'owner'
      and is_active = true
  );
$$;

create or replace function public.is_store_member()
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
      and role in ('owner', 'kasir')
      and is_active = true
  );
$$;

revoke execute on function public.is_store_member() from anon, public;
grant execute on function public.is_store_member() to authenticated;

-- Allow Owner to manage store_access rows (staff can still read their own row)
grant select, insert, update, delete on public.store_access to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'store_access' and policyname = 'store_access_owner_all'
  ) then
    create policy "store_access_owner_all"
      on public.store_access
      for all
      to authenticated
      using (public.is_store_owner())
      with check (public.is_store_owner());
  end if;
end $$;

-- Audit trail columns on operational tables
alter table public.transactions
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

alter table public.price_history
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

alter table public.stock_logs
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

alter table public.cashflow_logs
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

alter table public.setoran_tahu
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

alter table public.manual_debts
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

alter table public.customer_orders
  add column if not exists created_by_email text not null default '',
  add column if not exists created_by_name text not null default '';

-- Update RLS policies: operational tables allow active owner + kasir; price_history writes & allocation_posts remain owner-only
do $$
declare
  t text;
begin
  foreach t in array array[
    'transactions','stock_logs','cashflow_logs','setoran_tahu',
    'manual_debts','customer_orders','customer_aliases','customer_meta','daily_openings'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_delete', t);

    execute format('create policy %I on public.%I for select to authenticated using (public.is_store_member())', t || '_member_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_store_member())', t || '_member_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_store_member()) with check (public.is_store_member())', t || '_member_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_store_member())', t || '_member_delete', t);
  end loop;
end $$;

drop policy if exists "price_history_owner_select" on public.price_history;
create policy "price_history_member_select"
  on public.price_history
  for select
  to authenticated
  using (public.is_store_member());
