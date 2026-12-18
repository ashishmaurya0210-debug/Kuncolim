-- Phase 1: first table. A market is one college (later: a cluster or city).

create extension if not exists pgcrypto;

-- Keeps updated_at current on every table that has it.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.markets (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(trim(name)) between 2 and 120),
  slug                  text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  timezone              text not null default 'Asia/Kolkata',
  allowed_email_domains text[] not null default '{}',
  settings              jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

comment on table public.markets is 'A deployment location (a college in v1). Every market-scoped table references it.';
comment on column public.markets.settings is 'Admin-configurable business values, see docs/BUSINESS_RULES.md (⚙️ items).';

create trigger markets_set_updated_at
before update on public.markets
for each row execute function public.set_updated_at();

-- Row Level Security: anyone may read active markets (name, slug, timezone).
-- Writes happen only through the dashboard/migrations until admin tooling exists (Phase 7).
alter table public.markets enable row level security;

create policy "Active markets are readable by everyone"
on public.markets
for select
to anon, authenticated
using (active);

-- allowed_email_domains and settings are not secret, but keep the surface small:
-- expose only safe columns to anon/authenticated.
revoke select on public.markets from anon, authenticated;
grant select (id, name, slug, timezone, active) on public.markets to anon, authenticated;
