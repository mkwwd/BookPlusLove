import { categoryGroupLabel, type CategoryGroupRelation } from './bookCategory';

interface BookCategoryRow extends CategoryGroupRelation {
  label: string;
  main_code: string;
}

interface BookCopyRow {
  id: number;
  reg_no: string;
  status: string;
}

export interface BookRow {
  id: number;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  cover_url: string | null;
  description: string | null;
  page: string | null;
  price: string | null;
  pub_date: string | null;
  category_code: string | null;
  author_code: string | null;
  aladin_item_id: number | null;
  book_categories: BookCategoryRow | BookCategoryRow[] | null;
  book_copies: BookCopyRow[] | null;
}

export interface BookDetail {
  id: number;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  coverUrl: string | null;
  description: string | null;
  page: string | null;
  price: string | null;
  pubDate: string | null;
  categoryCode: string | null;
  authorCode: string | null;
  categoryLabel: string | null;
  aladinItemId: number | null;
  copies: BookCopyRow[];
}

export const detailFields =
  'id,isbn,title,author,publisher,cover_url,description,page,price,pub_date,category_code,author_code,aladin_item_id,book_categories(label,main_code,book_category_groups(label))' as const;

export function toBookDetail(data: BookRow): BookDetail {
  const category = data.book_categories
    ? Array.isArray(data.book_categories)
      ? data.book_categories[0]
      : data.book_categories
    : null;

  return {
    id: data.id,
    isbn: data.isbn,
    title: data.title,
    author: data.author,
    publisher: data.publisher,
    coverUrl: data.cover_url,
    description: data.description,
    page: data.page,
    price: data.price,
    pubDate: data.pub_date,
    categoryCode: data.category_code,
    authorCode: data.author_code,
    categoryLabel: category
      ? `${categoryGroupLabel(category)} > ${category.label}`
      : null,
    aladinItemId: data.aladin_item_id,
    copies: data.book_copies ?? [],
  };
}
