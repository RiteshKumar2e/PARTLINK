import type { Response } from 'express';

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export function ok<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ data });
}

export function paged<T>(res: Response, data: T[], meta: PageMeta): void {
  res.json({ data, meta: { ...meta, pageCount: Math.max(1, Math.ceil(meta.total / meta.pageSize)) } });
}

export function noContent(res: Response): void {
  res.status(204).end();
}
