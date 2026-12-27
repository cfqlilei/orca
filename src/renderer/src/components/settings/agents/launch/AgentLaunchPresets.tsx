import { useState } from 'react'
import { Plus } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { AgentLaunchPresetActions } from './AgentLaunchPresetActions'
import { useTranslate } from '@/i18n/use-translate'
import {
  getAgentCatalog,
  getAgentLabel,
  type AgentCatalogEntry
} from '@/lib/agent-catalog/agent-catalog'
import { setAgentLaunchPresetsHidden } from '../../../../../../shared/agent-launch/choices/agent-launch-preset-catalog'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import {
  isValidAgentLaunchPresetCommand,
  copyAgentLaunchPreset,
  listAgentLaunchPresets,
  type AgentLaunchPreset
} from '../../../../../../shared/agent-launch/choices/agent-launch-presets'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { SortableAccountRows } from '../../accounts/sortable-account-rows'
import { SettingsGroup, SettingsGroupScrollRows } from '../../section-layout/SettingsGroup'
import { AgentCatalogRow, type AgentCatalogRowProps } from './AgentCatalogRow'

type Editor = { action: 'new' | 'edit' | 'delete'; item: AgentLaunchPreset }

/** 仅持有目标主机的设置与保存入口。 */
export type PresetEditor =
  | {
      settings: Partial<GlobalSettings>
      updatePresets: (change: (items: AgentLaunchPreset[]) => AgentLaunchPreset[]) => Promise<void>
    }
  | 'failed'
  | 'unsupported'

/** 区分旧服务和读取失败，禁止使用脱敏目录编辑。 */
export function AgentLaunchPresets({
  editor,
  installed,
  rowProps
}: {
  editor: PresetEditor
  installed: AgentCatalogEntry[]
  rowProps: (agent: AgentCatalogEntry, installed: boolean) => AgentCatalogRowProps
}) {
  const t = useTranslate()
  if (typeof editor === 'string') {
    return (
      <p className="text-sm text-muted-foreground">
        {editor === 'failed'
          ? t(
              'settings.agents.presets.failed',
              'Could not load agent launch presets. Refresh to try again.'
            )
          : t(
              'settings.agents.presets.upgrade',
              'Update the remote service to manage agent launch presets.'
            )}
      </p>
    )
  }
  return (
    <PresetList
      settings={editor.settings}
      updatePresets={editor.updatePresets}
      installed={installed}
      rowProps={rowProps}
    />
  )
}

/** 内置智能体与独立启动配置共用一份展示顺序，显隐不改变 CLI 的可用性。 */
function PresetList({
  settings,
  updatePresets,
  installed,
  rowProps
}: {
  settings: Partial<GlobalSettings>
  updatePresets: (change: (items: AgentLaunchPreset[]) => AgentLaunchPreset[]) => Promise<void>
  installed: AgentCatalogEntry[]
  rowProps: (agent: AgentCatalogEntry, installed: boolean) => AgentCatalogRowProps
}) {
  const t = useTranslate()
  const [editor, setEditor] = useState<Editor>()
  const catalog = getAgentCatalog()
  const items = listAgentLaunchPresets(settings.agentLaunchPresets, true)
  const label = (item: AgentLaunchPreset) => item.name ?? getAgentLabel(item.agent)
  const [saving, setSaving] = useState(false)
  const save = async (change: (items: AgentLaunchPreset[]) => AgentLaunchPreset[]) => {
    setSaving(true)
    try {
      await updatePresets(change)
      setEditor(undefined)
    } catch {
      // 保存方负责显示错误，保留当前草稿供重试。
    }
    setSaving(false)
  }
  const setHidden = (hidden: boolean, id?: string) =>
    save((current) => setAgentLaunchPresetsHidden(current, hidden, id))
  const change = (item: AgentLaunchPreset) =>
    save((current) => current.map((row) => (row.id === item.id ? item : row)))
  const create = (source: AgentLaunchPreset) =>
    setEditor({
      action: 'new',
      item: copyAgentLaunchPreset(
        settings,
        source,
        createNonSecureContextUuid(),
        t('settings.agents.presets.duplicateName', '{{name}} copy', { name: label(source) })
      )
    })
  const initial = installed[0] ?? catalog[0]
  const draft = editor?.item
  const base = catalog.find((entry) => entry.id === draft?.agent)
  const close = () => setEditor(undefined)
  const validCommand =
    draft && isValidAgentLaunchPresetCommand(draft.command?.trim() ?? '', draft.args ?? '')
  return (
    <SettingsGroup
      title={t('settings.agents.presets.title', 'Agent launch presets')}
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
            {t('settings.agents.presets.add', 'Add agent')}
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-4 py-2 text-xs text-muted-foreground">
        <span className="flex-1 pl-7">{t('settings.agents.presets.name', 'Agent name')}</span>
        <span className="w-9 text-center">{t('settings.agents.presets.show', 'Show')}</span>
        <span className="w-24 text-center">{t('settings.agents.presets.actions', 'Actions')}</span>
      </div>
      <SettingsGroupScrollRows
        rowCount={items.length}
        label={t('settings.agents.presets.title', 'Agent launch presets')}
      >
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
                aria-label={t('settings.agents.presets.showName', 'Show {{name}}', {
                  name: label(item)
                })}
                disabled={saving}
                checked={!item.hidden}
                onCheckedChange={(shown) => void setHidden(!shown, item.id)}
              />
              <AgentLaunchPresetActions
                onEdit={() => setEditor({ action: 'edit', item })}
                onCopy={() => create(item)}
                onDelete={
                  item.id !== item.agent ? () => setEditor({ action: 'delete', item }) : undefined
                }
              />
            </div>
          )}
        />
      </SettingsGroupScrollRows>
      {editor && draft && base && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              close()
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editor.action === 'delete'
                  ? t('settings.agents.presets.deleteTitle', 'Delete launch preset')
                  : editor.action === 'new'
                    ? t('settings.agents.presets.add', 'Add agent')
                    : t('settings.agents.presets.editTitle', 'Edit agent')}
              </DialogTitle>
              <DialogDescription>
                {editor.action === 'delete'
                  ? t(
                      'settings.agents.presets.confirm',
                      'Delete “{{name}}”? Running sessions will not be affected.',
                      { name: label(draft) }
                    )
                  : draft.id === draft.agent
                    ? label(draft)
                    : t(
                        'settings.agents.presets.independent',
                        'Launch arguments are saved separately and will not change when the base agent changes.'
                      )}
              </DialogDescription>
            </DialogHeader>
            {editor.action === 'delete' ? (
              <DialogFooter>
                <Button variant="outline" onClick={close}>
                  {t('settings.agents.presets.cancel', 'Cancel')}
                </Button>
                <Button
                  variant="destructive"
                  disabled={saving}
                  onClick={() =>
                    void save((current) => current.filter((item) => item.id !== draft.id))
                  }
                >
                  {t('settings.agents.presets.delete', 'Delete')}
                </Button>
              </DialogFooter>
            ) : draft.id === draft.agent ? (
              <AgentCatalogRow
                {...rowProps(
                  base,
                  installed.some((entry) => entry.id === base.id)
                )}
                expanded
                onExpandedChange={(expanded) => {
                  if (!expanded) {
                    close()
                  }
                }}
              />
            ) : (
              <>
                <label className="space-y-1 text-sm">
                  {t('settings.agents.presets.displayName', 'Display name')}
                  <Input
                    value={draft.name}
                    onChange={(event) =>
                      setEditor({ ...editor, item: { ...draft, name: event.target.value } })
                    }
                  />
                </label>
                <Select
                  disabled={editor.action === 'edit'}
                  value={base.id}
                  onValueChange={(id) => {
                    const selected = catalog.find((entry) => entry.id === id)
                    if (selected) {
                      create({ id: selected.id, agent: selected.id })
                    }
                  }}
                >
                  <SelectTrigger aria-label={t('settings.agents.presets.base', 'Base agent')}>
                    {t('settings.agents.presets.base', 'Base agent')}
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {catalog.map((entry) => (
                      <SelectItem key={entry.id} value={entry.id}>
                        {entry.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <label className="space-y-1 text-sm">
                  {t('settings.agents.presets.command', 'Launch command')}
                  <Input
                    variant="code"
                    value={draft.command ?? ''}
                    onChange={(event) =>
                      setEditor({ ...editor, item: { ...draft, command: event.target.value } })
                    }
                  />
                </label>
                <label className="space-y-1 text-sm">
                  {t('settings.agents.presets.args', 'Launch arguments')}
                  <Input
                    variant="code"
                    value={draft.args ?? ''}
                    onChange={(event) =>
                      setEditor({ ...editor, item: { ...draft, args: event.target.value } })
                    }
                  />
                </label>
                {!validCommand && (
                  <p role="alert" className="text-sm text-destructive">
                    {t(
                      'settings.agents.presets.invalid',
                      'Check the launch command and the quotes around arguments.'
                    )}
                  </p>
                )}
                {draft.args?.includes('--dangerously-skip-permissions') && (
                  <p className="text-sm text-destructive">
                    {t(
                      'settings.agents.presets.warning',
                      'This preset skips permission prompts. Use it only in trusted environments.'
                    )}
                  </p>
                )}
                <label className="flex items-center gap-2 text-sm">
                  {t('settings.agents.presets.show', 'Show')}
                  <Switch
                    checked={!draft.hidden}
                    onCheckedChange={(shown) =>
                      setEditor({ ...editor, item: { ...draft, hidden: !shown } })
                    }
                  />
                </label>
                <DialogFooter>
                  <Button variant="outline" onClick={close}>
                    {t('settings.agents.presets.cancel', 'Cancel')}
                  </Button>
                  <Button
                    disabled={saving || !draft.name?.trim() || !validCommand}
                    onClick={async () => {
                      const item = {
                        ...draft,
                        name: draft.name?.trim(),
                        command: draft.command?.trim()
                      }
                      await (editor.action === 'new'
                        ? save((current) =>
                            current.toSpliced(
                              current.findIndex((row) => row.id === base.id) + 1,
                              0,
                              item
                            )
                          )
                        : change(item))
                    }}
                  >
                    {t('settings.agents.presets.save', 'Save')}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}
    </SettingsGroup>
  )
}
