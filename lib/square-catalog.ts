import { parseSquareProducts, squareProductsUrl, type SquareProductsPage } from "./square-menu";

const MAX_PAGES = 10;

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function fetchSquareCatalog() {
  const fetchedAt = new Date().toISOString();
  const pages: SquareProductsPage[] = [];
  const seen = new Set<string>();
  let expected: { total: number; perPage: number; pageCount: number } | undefined;

  for (let index = 1; index <= MAX_PAGES; index++) {
    const response = await fetch(squareProductsUrl(index), { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Square returned ${response.status} for the BLC menu`);
    const value: unknown = await response.json();
    const meta = object(value) && object(value.meta) && value.meta.pagination;
    if (!object(value) || !Array.isArray(value.data) || !object(meta)) throw new Error("Missing Square catalog pagination");
    const { total, per_page: perPage, total_pages: pageCount } = meta;
    if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0 ||
        typeof perPage !== "number" || !Number.isSafeInteger(perPage) || perPage < 1 || perPage > 100 ||
        typeof pageCount !== "number" || pageCount > MAX_PAGES ||
        (total === 0 ? pageCount !== 0 && pageCount !== 1 : pageCount !== Math.ceil(total / perPage)) ||
        meta.current_page !== index || meta.count !== value.data.length ||
        value.data.length !== Math.min(perPage, total - (index - 1) * perPage) ||
        (expected && (expected.total !== total || expected.perPage !== perPage || expected.pageCount !== pageCount))) {
      throw new Error("Inconsistent Square catalog pagination");
    }
    expected ??= { total, perPage, pageCount };

    for (const product of value.data) {
      if (!object(product) || typeof product.id !== "string" || !product.id.trim() || seen.has(product.id) ||
          typeof product.name !== "string" || !product.name.replace(/\s*\$\s*\d+(\.\d+)?\s*$/, "").replace(/^breakfast\s*[-–—:]\s*/i, "").trim() ||
          (product.badges != null && (!object(product.badges) ||
            (product.badges.out_of_stock != null && typeof product.badges.out_of_stock !== "boolean")))) {
        throw new Error("Invalid or repeated Square product");
      }
      seen.add(product.id);
    }
    pages.push(value as SquareProductsPage);
    if (index >= pageCount) return { fetchedAt, dishes: parseSquareProducts(pages) };
  }
  throw new Error("Square catalog exceeds the page limit");
}
