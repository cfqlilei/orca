import { z } from 'zod'

/** 插件与运行端共用请求边界，避免两端分页上限不一致。 */
export function pickerFields() {
  return {
    offset: z.number().int().nonnegative(),
    limit: z.number().int().positive().max(500),
    query: z.string().max(8192),
    selected: z.string().max(4096).optional(),
    revision: z.string().max(128).optional(),
    locale: z.enum(['zh', 'en']).optional()
  }
}

/** 只接收当前历史页的完整对象标识。 */
export function graphFields() {
  return {
    reuseSnapshot: z.boolean().optional(),
    shas: z.array(z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)).max(500),
    branch: z.string().max(1024).optional()
  }
}
