export type RuntimeHistoryAnswer = {
  items: {
    id: string
    parentIds: string[]
    subject: string
    author?: string
    timestamp?: number
    statistics?: { files: number; insertions: number; deletions: number }
    references?: { name?: string }[]
  }[]
  hasMore: boolean
}

/** Maps one runtime history page to the plugin answer; statistics are null when the host read none. */
export function projectGitHistoryAnswer(answer: RuntimeHistoryAnswer) {
  return {
    commits: answer.items.map((item) => ({
      sha: item.id,
      parents: item.parentIds,
      author: item.author ?? null,
      timestamp: item.timestamp ?? null,
      subject: item.subject,
      refs: (item.references ?? []).flatMap((ref) => (ref.name ? [ref.name] : [])),
      statistics: item.statistics ?? null
    })),
    hasMore: answer.hasMore
  }
}
