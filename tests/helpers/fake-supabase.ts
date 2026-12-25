/**
 * Just enough of the Supabase client for route-handler tests: chainable query
 * builders over in-memory tables, a storage bucket and an auth user.
 */
type Row = Record<string, unknown>;

export function createFakeSupabase(options: {
  userId: string | null;
  tables?: Record<string, Row[]>;
  /** Columns with a unique constraint, per table. */
  unique?: Record<string, string>;
}) {
  const tables: Record<string, Row[]> = options.tables ?? {};
  const files = new Map<string, Uint8Array>();
  let sequence = 0;

  function from(name: string) {
    const rows = (tables[name] ??= []);
    const filters: ((row: Row) => boolean)[] = [];
    let action: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let conflict = "id";
    let payload: Row[] = [];
    let patch: Row = {};
    let limit = Infinity;
    let offset = 0;
    let failure: { message: string; code: string } | null = null;

    const run = (): Row[] => {
      failure = null;
      const key = options.unique?.[name];
      if (action === "insert" && key && payload.some((p) => rows.some((r) => r[key] === p[key]))) {
        failure = { message: "duplicate key", code: "23505" };
        return [];
      }
      if (action === "upsert") {
        for (const value of payload) {
          const existing = rows.find((row) => row[conflict] === value[conflict]);
          if (existing) Object.assign(existing, value);
          else rows.push({ ...value });
        }
        return payload;
      }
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
      return matched.slice(offset, offset + limit);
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
      upsert: (value: Row, settings: { onConflict: string }) => {
        action = "upsert";
        payload = [value];
        conflict = settings.onConflict;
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
      gte: (column: string, value: string) => {
        filters.push((row) => String(row[column]) >= value);
        return builder;
      },
      lt: (column: string, value: string) => {
        filters.push((row) => String(row[column]) < value);
        return builder;
      },
      // Only the "a.not.is.null,b.not.is.null" form the app uses.
      or: (expression: string) => {
        const columns = expression.split(",").map((part) => {
          const [column, ...rest] = part.split(".");
          if (rest.join(".") !== "not.is.null") throw new Error(`Unsupported filter: ${part}`);
          return column!;
        });
        filters.push((row) => columns.some((column) => row[column] != null));
        return builder;
      },
      range: (from: number, to: number) => {
        offset = from;
        limit = to - from + 1;
        return builder;
      },
      order: () => builder,
      limit: (count: number) => {
        limit = count;
        return builder;
      },
      single: async () => {
        const data = run()[0] ?? null;
        return { data, error: data ? null : (failure ?? { message: "no rows", code: "PGRST116" }) };
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: <T>(resolve: (value: { data: Row[]; error: typeof failure }) => T) => {
        const data = run();
        return Promise.resolve({ data, error: failure }).then(resolve);
      },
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
    list: async (folder: string, page: { limit: number; offset: number }) => ({
      data: [...files.keys()]
        .filter((path) => path.startsWith(`${folder}/`))
        .slice(page.offset, page.offset + page.limit)
        .map((path) => ({ name: path.slice(folder.length + 1) })),
      error: null,
    }),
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
