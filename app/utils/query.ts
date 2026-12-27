import type { z } from 'zod'

const QUERY_PAGE_SIZE = 1000

// Supabase silently caps a response at 1000 rows by default, whatever limit is
// asked for, so open-ended reads go page by page. The query needs a unique order.
export async function fetchAllRows<T>(
  rowsSchema: z.ZodType<T[]>,
  fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown, error: unknown }>
) {
  const rows: T[] = []

  for (let from = 0; ; from += QUERY_PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + QUERY_PAGE_SIZE - 1)
    if (error) throw error

    const pageRows = rowsSchema.parse(data ?? [])
    rows.push(...pageRows)

    if (pageRows.length < QUERY_PAGE_SIZE) return rows
  }
}
