import { expect, it } from 'vitest'
import { pickerPage, projectBranches } from './git-picker'

it('filters before slicing and anchors selection without duplicating boundary rows', () => {
  const rows = Array.from({ length: 111 }, (_, i) => ({ name: `repo-${i}` }))
  const page = { offset: 0, limit: 30, query: '' }
  const key = (item: { name: string }) => item.name
  expect(pickerPage(rows, page, key, key, 'v').items).toEqual(rows.slice(0, 30))
  expect(pickerPage(rows, { ...page, query: ' REPO-110 ' }, key, key, 'v')).toEqual({
    total: 1,
    offset: 0,
    items: rows.slice(-1),
    revision: 'v'
  })
  expect(pickerPage(rows, { ...page, selected: 'repo-98' }, key, key, 'v').offset).toBe(88)
  expect(pickerPage(rows, { ...page, offset: 111 }, key, key, 'v').items).toEqual([])
})

it('keeps worktree badges and exact remote branch names separate from suffix matches', () => {
  const refs = [
    { category: 'branches', name: 'topic', revision: 'a', worktreePath: '/repo' },
    { category: 'branches', name: 'x/topic', revision: 'a' },
    { category: 'remote branches', name: 'origin/x/topic', revision: 'a' }
  ]
  expect(projectBranches(refs, 'topic')).toEqual([
    { name: 'topic', sha: 'a', isHead: true, worktree: true, pushed: false },
    { name: 'x/topic', sha: 'a', isHead: false, worktree: false, pushed: true }
  ])
})
