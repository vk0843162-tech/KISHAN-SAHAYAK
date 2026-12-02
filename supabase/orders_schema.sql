-- Paste and run this SQL in your Supabase Dashboard -> SQL Editor

create table if not exists public.orders (
  id bigint generated always as identity primary key,
  first_name text not null,
  last_name text not null,
  email text not null,
  street_address text not null,
  city text not null,
  zip_code text not null,
  product_name text not null,
  total_amount numeric not null,
  created_at timestamp not null default now()
);

alter table public.orders enable row level security;

drop policy if exists "Allow public order inserts" on public.orders;
create policy "Allow public order inserts"
  on public.orders
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow public order reads" on public.orders;
create policy "Allow public order reads"
  on public.orders
  for select
  to anon, authenticated
  using (true);
