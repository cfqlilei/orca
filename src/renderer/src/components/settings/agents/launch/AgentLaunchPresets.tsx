import { useState } from 'react'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { getAgentCatalog, getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { setAgentLaunchPresetsHidden } from '../../../../../../shared/agent-launch/choices/agent-launch-preset-catalog'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import {
  copyAgentLaunchPreset,
  listAgentLaunchPresets,
  type AgentLaunchPreset
} from '../../../../../../shared/agent-launch/choices/agent-launch-presets'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { SortableAccountRows } from '../../accounts/sortable-account-rows'
import { SettingsGroup, SettingsGroupScrollRows } from '../../section-layout/SettingsGroup'
import {
  AgentLaunchPresetDialog,
  type Editor,
  type PresetRows,
  type SavePresets
} from './AgentLaunchPresetDialog'

/** 编辑器只接收当前宿主的配置和保存入口。 */
export type PresetEditor = {
  settings: Partial<GlobalSettings>
  updatePresets: SavePresets
}

/** 未取得授权快照时仅展示原因，不用脱敏目录替代。 */
export function AgentLaunchPresets({
  editor,
  ...rows
}: PresetRows & { editor: PresetEditor | string }) {
  return typeof editor === 'string' ? (
    <p className="text-sm text-muted-foreground">{editor}</p>
  ) : (
    <PresetList {...editor} {...rows} />
  )
}

/** 内置智能体与独立启动配置共用一份展示顺序，显隐不改变 CLI 的可用性。 */
function PresetList({ settings, updatePresets, installed, rowProps }: PresetEditor & PresetRows) {
  const t = useTranslate()
  const title = t('settings.agents.presets.title', 'Agent launch presets')
  const addAgent = t('settings.agents.presets.add', 'Add agent')
  const [editor, setEditor] = useState<Editor>()
  const catalog = getAgentCatalog()
  const items = listAgentLaunchPresets(settings.agentLaunchPresets, true)
  const label = (item: AgentLaunchPreset) => item.name ?? getAgentLabel(item.agent)
  const [saving, setSaving] = useState(false)
  const save: SavePresets = (change) => {
    setSaving(true)
    return updatePresets(change)
      .then(
        () => setEditor(undefined),
        () => {
          // 保存方已提示错误，保留当前草稿供重试。
        }
      )
      .finally(() => setSaving(false))
  }
  const setHidden = (hidden: boolean, id?: string) =>
    save((current) => setAgentLaunchPresetsHidden(current, hidden, id))
  const create = (source: AgentLaunchPreset) =>
    setEditor({
      action: 'new',
      item: copyAgentLaunchPreset(
        settings,
        source,
        createNonSecureContextUuid(),
        t('settings.agents.presets.copyName', '{{name}} copy', { name: label(source) })
      )
    })
  const initial = installed[0] ?? catalog[0]
  return (
    <SettingsGroup
      title={title}
      wrapAction
      action={
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="xs"
            variant="outline"
            disabled={saving || !items.some((item) => item.hidden)}
            onClick={() => void setHidden(false)}
          >
            {t('settings.agents.presets.enableAll', 'Enable all')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={saving || !items.some((item) => !item.hidden)}
            onClick={() => void setHidden(true)}
          >
            {t('settings.agents.presets.disableAll', 'Disable all')}
          </Button>
          <Button
            disabled={saving}
            size="xs"
            variant="ghost"
            onClick={() => create({ id: initial.id, agent: initial.id })}
          >
            <Plus />
            {addAgent}
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-4 py-2 text-xs text-muted-foreground">
        <span className="flex-1 pl-7">{t('settings.agents.presets.agentName', 'Agent name')}</span>
        <span className="w-9 text-center">{t('settings.agents.presets.show', 'Show')}</span>
        <span className="w-24 text-center">{t('settings.agents.presets.actions', 'Actions')}</span>
      </div>
      <SettingsGroupScrollRows rowCount={items.length} label={title}>
        <SortableAccountRows
          accounts={items}
          t={t}
          reorder={{
            label,
            saving,
            move: (ids) =>
              void save((current) => {
                const order = new Map(ids.map((id, index) => [id, index]))
                return current.toSorted(
                  (a, b) => (order.get(a.id) ?? ids.length) - (order.get(b.id) ?? ids.length)
                )
              })
          }}
          renderAccount={(item, handle) => (
            <div
              className={`relative flex items-center gap-4 py-2 pl-7 ${item.hidden ? 'opacity-60' : ''}`}
            >
              {handle}
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <AgentIcon agent={item.agent} size={16} />
                <span className="truncate text-sm">{label(item)}</span>
              </div>
              <Switch
                aria-label={t('settings.agents.presets.showAgent', 'Show {{agent}}', {
                  agent: label(item)
                })}
                disabled={saving}
                checked={!item.hidden}
                onCheckedChange={(shown) => void setHidden(!shown, item.id)}
              />
              <div className="flex w-24">
                <Action
                  title={t('settings.agents.presets.edit', 'Edit')}
                  onClick={() => setEditor({ action: 'edit', item })}
                >
                  <Pencil />
                </Action>
                <Action title={t('common.copy', 'Copy')} onClick={() => create(item)}>
                  <Copy />
                </Action>
                {item.id !== item.agent && (
                  <Action
                    title={t('common.delete', 'Delete')}
                    destructive
                    onClick={() => setEditor({ action: 'delete', item })}
                  >
                    <Trash2 />
                  </Action>
                )}
              </div>
            </div>
          )}
        />
      </SettingsGroupScrollRows>
      {editor && (
        <AgentLaunchPresetDialog
          editor={editor}
          setEditor={setEditor}
          installed={installed}
          rowProps={rowProps}
          create={create}
          save={save}
          saving={saving}
        />
      )}
    </SettingsGroup>
  )
}

/** 悬停提示和键盘读屏共用同一操作名称。 */
function Action({
  title,
  onClick,
  destructive,
  children
}: {
  title: string
  onClick: () => void
  destructive?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant={destructive ? 'ghost-muted-destructive' : 'ghost'}
          aria-label={title}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {title}
      </TooltipContent>
    </Tooltip>
  )
}
