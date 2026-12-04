-- =====================================================================
-- Rana Dairy Collection — Supabase schema
-- Run this whole file once in: Supabase Dashboard -> SQL Editor -> New query
-- Safe to re-run: uses IF NOT EXISTS / DROP POLICY IF EXISTS.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.settings (
  user_id               uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  business_name         text not null default 'My Dairy',
  default_purchase_rate numeric(10,2) check (default_purchase_rate is null or default_purchase_rate >= 0),
  default_sale_rate     numeric(10,2) check (default_sale_rate is null or default_sale_rate >= 0),
  week_start            smallint not null default 1 check (week_start between 0 and 6), -- 0=Sun, 1=Mon ...
  updated_at            timestamptz not null default now()
);

create table if not exists public.customers (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (length(trim(name)) > 0),
  phone         text,
  address       text,
  is_supplier   boolean not null default false,
  is_buyer      boolean not null default false,
  purchase_rate numeric(10,2) check (purchase_rate is null or purchase_rate >= 0), -- per-supplier default
  sale_rate     numeric(10,2) check (sale_rate is null or sale_rate >= 0),         -- per-buyer default
  notes         text,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  constraint customers_has_type check (is_supplier or is_buyer)
);

-- Milk collected FROM suppliers
create table if not exists public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  entry_date  date not null,
  shift       text not null check (shift in ('morning','evening')),
  quantity_kg numeric(10,2) not null check (quantity_kg > 0),
  rate        numeric(10,2) check (rate is null or rate >= 0),
  amount      numeric(12,2) generated always as (round(quantity_kg * coalesce(rate, 0), 2)) stored,
  created_at  timestamptz not null default now()
);

-- Milk sold / delivered TO buyers
create table if not exists public.sales (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  entry_date  date not null,
  shift       text not null check (shift in ('morning','evening')),
  quantity_kg numeric(10,2) not null check (quantity_kg > 0),
  rate        numeric(10,2) check (rate is null or rate >= 0),
  amount      numeric(12,2) generated always as (round(quantity_kg * coalesce(rate, 0), 2)) stored,
  paid        boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Cash paid out to suppliers (or received from buyers, if ever needed)
create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  direction   text not null check (direction in ('paid','received')),
  amount      numeric(12,2) not null check (amount > 0),
  pay_date    date not null default current_date,
  note        text,
  created_at  timestamptz not null default now()
);

-- Finalised ("closed") weeks. A closed week cannot be edited until re-opened.
create table if not exists public.week_closings (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null,
  week_end   date not null,
  snapshot   jsonb,
  closed_at  timestamptz not null default now(),
  unique (user_id, week_start),
  check (week_end >= week_start)
);

-- ---------- Indexes ---------------------------------------------------

create index if not exists collections_user_date_idx on public.collections (user_id, entry_date);
create index if not exists collections_customer_idx  on public.collections (customer_id);
create index if not exists sales_user_date_idx       on public.sales (user_id, entry_date);
create index if not exists sales_customer_idx        on public.sales (customer_id);
create index if not exists payments_customer_idx     on public.payments (customer_id);
create index if not exists customers_user_idx        on public.customers (user_id);

-- ---------- Week-closing protection ----------------------------------
-- Blocks insert/update/delete of entries that fall inside a closed week.
-- Exception: toggling only the "paid" flag on a sale is always allowed
-- (money can still be collected after a week is finalised).

create or replace function public.block_closed_week()
returns trigger
language plpgsql
as $$
declare
  d_new date;
  d_old date;
begin
  if tg_op in ('UPDATE', 'DELETE') then d_old := old.entry_date; end if;
  if tg_op in ('INSERT', 'UPDATE') then d_new := new.entry_date; end if;

  -- Only the sales table has a "paid" column, so this is nested (not one big AND)
  -- to make sure "new.paid" is never evaluated for the collections table.
  if tg_op = 'UPDATE' and tg_table_name = 'sales' then
    if new.paid is distinct from old.paid
       and new.customer_id = old.customer_id
       and new.entry_date  = old.entry_date
       and new.shift       = old.shift
       and new.quantity_kg = old.quantity_kg
       and new.rate is not distinct from old.rate then
      return new;
    end if;
  end if;

  if exists (
    select 1 from public.week_closings w
    where w.user_id = auth.uid()
      and ((d_new is not null and d_new between w.week_start and w.week_end)
        or (d_old is not null and d_old between w.week_start and w.week_end))
  ) then
    raise exception 'WEEK_CLOSED: this week is finalised. Re-open it from Reports to edit.'
      using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists collections_block_closed on public.collections;
create trigger collections_block_closed
  before insert or update or delete on public.collections
  for each row execute function public.block_closed_week();

drop trigger if exists sales_block_closed on public.sales;
create trigger sales_block_closed
  before insert or update or delete on public.sales
  for each row execute function public.block_closed_week();

-- ---------- Row Level Security ---------------------------------------
-- Every row belongs to one user (user_id = auth.uid()). Nobody else can
-- read or write it. The browser only ever uses the public "anon" key, which
-- is harmless on its own because of these policies.

alter table public.settings      enable row level security;
alter table public.customers     enable row level security;
alter table public.collections   enable row level security;
alter table public.sales         enable row level security;
alter table public.payments      enable row level security;
alter table public.week_closings enable row level security;

drop policy if exists settings_own on public.settings;
create policy settings_own on public.settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists customers_own on public.customers;
create policy customers_own on public.customers for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists week_closings_own on public.week_closings;
create policy week_closings_own on public.week_closings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Tables that reference a customer additionally verify the customer is yours.
drop policy if exists collections_own on public.collections;
create policy collections_own on public.collections for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()));

drop policy if exists sales_own on public.sales;
create policy sales_own on public.sales for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()));

drop policy if exists payments_own on public.payments;
create policy payments_own on public.payments for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()));

-- Anonymous (not logged-in) visitors get no access at all.
revoke all on public.settings, public.customers, public.collections,
              public.sales, public.payments, public.week_closings from anon;
grant select, insert, update, delete on public.settings, public.customers, public.collections,
              public.sales, public.payments, public.week_closings to authenticated;
