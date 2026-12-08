begin;

create table if not exists public.book_favorites (
  user_id bigint not null references public.users(id) on delete cascade,
  book_id bigint not null references public.books(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create index if not exists book_favorites_user_created_idx
  on public.book_favorites (user_id, created_at desc, book_id desc);
create index if not exists book_favorites_book_idx
  on public.book_favorites (book_id);

alter table public.book_favorites enable row level security;
revoke all on table public.book_favorites from public, anon, authenticated;
grant select, insert, update, delete on table public.book_favorites to service_role;

commit;
