/** Centralized HTTP client: cookies, CSRF header, consistent error shape. */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: { issues?: { path: string; message: string }[]; errors?: unknown[] } & Record<string, unknown>,
  ) {
    super(message);
  }
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of this.details?.issues ?? []) if (!out[i.path]) out[i.path] = i.message;
    return out;
  }
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}
export interface Paged<T> {
  data: T[];
  meta: PageMeta;
}

type Query = Record<string, string | number | boolean | undefined | null>;

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  form?: FormData;
}

export function buildQuery(query?: Query): string {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function raw(path: string, opts: Options = {}): Promise<unknown> {
  const headers: Record<string, string> = { 'X-PartLink-Client': 'web' };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}${buildQuery(opts.query)}`, {
      method: opts.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the PARTLINK server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined;
  const json = (await res.json().catch(() => null)) as
    | { data?: unknown; meta?: PageMeta; error?: { code: string; message: string; status?: number; details?: ApiError['details'] } }
    | null;
  // Expected failures (e.g. a wrong password) may arrive as 200 with an error body; see the login route.
  if (!res.ok || json?.error) {
    throw new ApiError(json?.error?.status ?? res.status, json?.error?.code ?? 'INTERNAL', json?.error?.message ?? `Request failed (${res.status}).`, json?.error?.details);
  }
  return json;
}

export async function api<T>(path: string, opts?: Options): Promise<T> {
  const json = (await raw(path, opts)) as { data: T } | undefined;
  return json?.data as T;
}

export async function apiPaged<T>(path: string, query?: Query): Promise<Paged<T>> {
  return (await raw(path, { query })) as Paged<T>;
}

export const uploadUrl = (path: string | null | undefined) => (path ? `${BASE}${path}` : null);
