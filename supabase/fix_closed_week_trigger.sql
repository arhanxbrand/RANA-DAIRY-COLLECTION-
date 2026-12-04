-- Fix for: record "new" has no field "paid"
-- Run this once in Supabase -> SQL Editor if you created the tables with the first version of schema.sql.
-- It only replaces one function; your data is not touched.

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
