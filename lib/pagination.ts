export type Page<T> = { items: T[]; nextCursor: string | null };

export class PaginationError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function paginationResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function paginationErrorResponse(error: unknown) {
  if (error instanceof PaginationError) return paginationResponse({ error: error.message }, error.status);
  console.error("[pagination]", error);
  return paginationResponse({ error: "Couldn't load this list. Try again." }, 503);
}
