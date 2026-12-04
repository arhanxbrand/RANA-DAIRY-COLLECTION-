-- =====================================================================
-- Graphic Designer Portfolio — Supabase setup
-- Run this whole file once: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

-- One row only: your name, tagline, about text and contact links.
-- owner_id = the account that owns the site (the first one that logs in to Admin).
create table if not exists public.site_profile (
  id         smallint primary key default 1 check (id = 1),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text,
  tagline    text,
  about      text,
  whatsapp   text,
  email      text,
  instagram  text,
  updated_at timestamptz not null default now()
);

-- Every design you upload.
create table if not exists public.works (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) > 0),
  category    text not null,
  description text,
  image_path  text not null,   -- full size file in Storage
  thumb_path  text not null,   -- small preview file in Storage
  width       integer,
  height      integer,
  size_bytes  bigint not null default 0,
  featured    boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists works_created_idx on public.works (created_at desc);

-- ---------- Who is the owner? ----------------------------------------

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.site_profile p where p.owner_id = auth.uid());
$$;

-- ---------- Row Level Security ---------------------------------------
-- Visitors (not logged in) can only READ. Only the owner can add/change/delete.

alter table public.site_profile enable row level security;
alter table public.works       enable row level security;

drop policy if exists profile_read on public.site_profile;
create policy profile_read on public.site_profile for select to anon, authenticated using (true);

-- The very first logged-in user can create the profile row and becomes the owner.
drop policy if exists profile_claim on public.site_profile;
create policy profile_claim on public.site_profile for insert to authenticated
  with check (owner_id = auth.uid() and not exists (select 1 from public.site_profile));

drop policy if exists profile_update on public.site_profile;
create policy profile_update on public.site_profile for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists works_read on public.works;
create policy works_read on public.works for select to anon, authenticated using (true);

drop policy if exists works_insert on public.works;
create policy works_insert on public.works for insert to authenticated with check (public.is_owner());

drop policy if exists works_update on public.works;
create policy works_update on public.works for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists works_delete on public.works;
create policy works_delete on public.works for delete to authenticated using (public.is_owner());

grant select on public.site_profile, public.works to anon;
grant select, insert, update, delete on public.site_profile, public.works to authenticated;

-- ---------- Image storage --------------------------------------------
-- Public bucket: anyone can VIEW images, only the owner can upload/delete.

insert into storage.buckets (id, name, public)
values ('portfolio', 'portfolio', true)
on conflict (id) do update set public = true;

drop policy if exists portfolio_read on storage.objects;
create policy portfolio_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'portfolio');

drop policy if exists portfolio_insert on storage.objects;
create policy portfolio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio' and public.is_owner());

drop policy if exists portfolio_update on storage.objects;
create policy portfolio_update on storage.objects for update to authenticated
  using (bucket_id = 'portfolio' and public.is_owner());

drop policy if exists portfolio_delete on storage.objects;
create policy portfolio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio' and public.is_owner());
