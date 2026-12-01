import type { Report, SharedView, Visibility } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try { res = await fetch(path, init); }
  catch { throw new ApiError(0, '连不上服务器，检查一下网络再试'); }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `请求失败（${res.status}）`);
  return data as T;
}
const json = (body: unknown, headers: Record<string, string> = {}) => ({
  headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const bearer = (token?: string | null): Record<string, string> => (token ? { authorization: 'Bearer ' + token } : {});

export interface Created { report_id: string; view_url: string; manage_token?: string; created_at: string; deduplicated: boolean }

export const createReport = (body: { report: Report; display_name?: string; visibility: Visibility }, key: string) =>
  call<Created>('/api/reports', { method: 'POST', ...json(body, { 'idempotency-key': key }) });

export const getReport = (id: string, token?: string | null) =>
  call<SharedView>('/api/reports/' + id, { headers: bearer(token) });

export interface Patch {
  display_name?: string | null; visibility?: Visibility; top_project_name?: string | null;
  chat_style?: { bubbles?: string[] | null; summary?: string | null }; heatmap_stories?: Report['heatmap_stories'];
}
export const patchReport = (id: string, token: string, patch: Patch) =>
  call<SharedView>('/api/reports/' + id, { method: 'PATCH', ...json(patch, bearer(token)) });

export const deleteReport = (id: string, token: string) =>
  call<void>('/api/reports/' + id, { method: 'DELETE', headers: bearer(token) });

/* manage_token lives only in this browser */
const tokenKey = (id: string) => 'recap:manage:' + id;
export const tokens = {
  get: (id: string) => { try { return localStorage.getItem(tokenKey(id)); } catch { return null; } },
  set: (id: string, t: string) => { try { localStorage.setItem(tokenKey(id), t); } catch { /* private mode */ } },
  drop: (id: string) => { try { localStorage.removeItem(tokenKey(id)); } catch { /* ignore */ } },
};
