import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { AgentLaunchPicker } from './AgentLaunchPicker'
import {
  entry,
  menuModel,
  openDropdown,
  waitForLauncherElement
} from './agent-launch-picker-fixture-model'

const model = menuModel(
  [entry('claude', 'Claude', ['terminal'])],
  [
    { id: 'claude-dev', agent: 'claude', name: 'Claude Dev' },
    { id: 'claude-review', agent: 'claude', name: 'Claude Review' }
  ]
)

/** 让选择器从检测结果构建条目，验证同一 CLI 的两个预设不会合并。 */
function NamedPresetPicker(): React.JSX.Element {
  const [pick, setPick] = useState<{ entry?: string; draft?: string }>()
  return (
    <div
      className="min-h-[520px] bg-background p-4"
      data-picked-entry={pick?.entry}
      data-picked-draft={pick?.draft}
    >
      <AgentLaunchPicker
        model={model}
        worktreeId="fixture-main"
        agent={null}
        cli
        onPick={(_, draft, selected) => {
          setPick({ entry: selected?.presetId, draft: draft?.presetId })
        }}
      />
    </div>
  )
}

export const namedPresets = defineFixture({
  width: 620,
  render: () => <NamedPresetPicker />,
  interact: async () => {
    await openDropdown()
    await waitForLauncherElement('[role="menuitem"]:not([aria-disabled="true"])')
    const rows = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const dev = rows.find((row) => row.textContent?.includes('Claude Dev'))
    const review = rows.find((row) => row.textContent?.includes('Claude Review'))
    if (!dev || !review || dev === review) {
      throw new Error('Expected distinct Claude Dev and Claude Review menu items')
    }
    review.click()
    await waitForLauncherElement(
      '[data-picked-entry="claude-review"][data-picked-draft="claude-review"]'
    )
  }
})
