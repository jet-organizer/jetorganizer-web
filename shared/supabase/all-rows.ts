// PostgREST limits each response. Never silently drop later records.
export async function allRows<T>(query: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: unknown;
}>) {
  const rows: T[] = [];
  const size = 500;
  while (true) {
    const { data, error } = await query(rows.length, rows.length + size - 1);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
