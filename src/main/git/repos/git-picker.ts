import { createHash } from 'node:crypto'

type PickerRequest = { offset: number; limit: number; query: string; selected?: string }
type Ref = { category?: string; name: string; revision?: string; worktreePath?: string }

/** 仅携带匹配修订号的连续翻页复用快照。首次打开和刷新重新读取。 */
export function pickerSnapshot<T>() {
  const entries = new Map<string, { rows: T; revision: string; expires: number }>()
  return async (key: string, revision: string | true | undefined, load: () => Promise<T>) => {
    const entry = entries.get(key)
    if (entry && (revision === true || entry.revision === revision) && entry.expires > Date.now()) {
      return entry
    }
    const rows = await load()
    const next = {
      rows,
      revision: createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 32),
      expires: Date.now() + 30_000
    }
    entries.delete(key)
    if (entries.size >= 8) {
      entries.delete(entries.keys().next().value!)
    }
    entries.set(key, next)
    return next
  }
}

/** 全局过滤后按键定位，单条请求精确获取已选项。 */
export function pickerPage<T>(
  rows: T[],
  params: PickerRequest,
  key: (row: T) => string,
  label: (row: T) => string,
  revision: string
) {
  const needle = params.query.trim().toLowerCase()
  const matched = needle
    ? rows.filter(
        (row) =>
          key(row).toLowerCase().includes(needle) || label(row).toLowerCase().includes(needle)
      )
    : rows
  const offset =
    params.selected === undefined
      ? params.offset
      : Math.max(
          0,
          matched.findIndex((row) => key(row) === params.selected) - Math.floor(params.limit / 3)
        )
  return {
    items: matched.slice(offset, offset + params.limit),
    total: matched.length,
    offset,
    revision
  }
}

/** 仅去掉远端名这一段，避免对带斜线的分支做后缀误匹配。 */
export function projectBranches(refs: Ref[], branch: string) {
  const pushed = new Set<string>()
  for (const ref of refs) {
    const slash = ref.name.indexOf('/')
    if (ref.category === 'remote branches' && slash > 0) {
      pushed.add(`${ref.name.slice(slash + 1)}\0${ref.revision}`)
    }
  }
  return refs
    .filter((ref) => ref.category === 'branches')
    .map((ref) => ({
      name: ref.name,
      sha: ref.revision ?? null,
      isHead: ref.name === branch,
      pushed: pushed.has(`${ref.name}\0${ref.revision}`),
      worktree: Boolean(ref.worktreePath)
    }))
}
