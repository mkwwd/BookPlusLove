-- Run each CREATE separately, outside a transaction, on a live database.
create index concurrently if not exists book_copies_book_id_idx
  on public.book_copies (book_id);

create index concurrently if not exists books_created_at_id_idx
  on public.books (created_at desc, id desc);
