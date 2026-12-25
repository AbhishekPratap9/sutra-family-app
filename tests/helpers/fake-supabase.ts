/**
 * Just enough of the Supabase client for route-handler tests: chainable query
 * builders over in-memory tables, a storage bucket and an auth user.
 */
type Row = Record<string, unknown>;

export function createFakeSupabase(options: {
  userId: string | null;
  tables?: Record<string, Row[]>;
}) {
  const tables: Record<string, Row[]> = options.tables ?? {};
  const files = new Map<string, Uint8Array>();
  let sequence = 0;

  function from(name: string) {
    const rows = (tables[name] ??= []);
    const filters: ((row: Row) => boolean)[] = [];
    let action: "select" | "insert" | "update" | "delete" = "select";
    let payload: Row[] = [];
    let patch: Row = {};
    let limit = Infinity;

    const run = () => {
      if (action === "insert") {
        const inserted = payload.map((row) => ({
          id: row.id ?? `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`,
          created_at: new Date().toISOString(),
          ...row,
        }));
        rows.push(...inserted);
        return inserted;
      }
      const matched = rows.filter((row) => filters.every((filter) => filter(row)));
      if (action === "update") for (const row of matched) Object.assign(row, patch);
      if (action === "delete") for (const row of matched) rows.splice(rows.indexOf(row), 1);
      return matched.slice(0, limit);
    };

    const builder = {
      select: () => builder,
      insert: (value: Row | Row[]) => {
        action = "insert";
        payload = Array.isArray(value) ? value : [value];
        return builder;
      },
      update: (value: Row) => {
        action = "update";
        patch = value;
        return builder;
      },
      delete: () => {
        action = "delete";
        return builder;
      },
      eq: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return builder;
      },
      neq: (column: string, value: unknown) => {
        filters.push((row) => row[column] !== value);
        return builder;
      },
      order: () => builder,
      limit: (count: number) => {
        limit = count;
        return builder;
      },
      single: async () => {
        const data = run()[0] ?? null;
        return { data, error: data ? null : { message: "no rows", code: "PGRST116" } };
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: <T>(resolve: (value: { data: Row[]; error: null }) => T) =>
        Promise.resolve({ data: run(), error: null }).then(resolve),
    };
    return builder;
  }

  const bucket = {
    upload: async (path: string, bytes: Uint8Array) => {
      files.set(path, bytes);
      return { error: null };
    },
    copy: async (source: string, target: string) => {
      const bytes = files.get(source);
      if (!bytes) return { error: { message: "not found" } };
      files.set(target, bytes);
      return { error: null };
    },
    remove: async (paths: string[]) => {
      for (const path of paths) files.delete(path);
      return { error: null };
    },
    createSignedUrls: async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://signed.test/${path}` })),
      error: null,
    }),
  };

  return {
    tables,
    files,
    client: {
      auth: {
        getUser: async () => ({
          data: {
            user: options.userId ? { id: options.userId, email: "tester@example.com" } : null,
          },
          error: null,
        }),
      },
      from,
      storage: { from: () => bucket },
    },
  };
}
