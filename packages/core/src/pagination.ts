export type Page<T> = { items: T[]; nextCursor: string | null };

export class PaginationError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
