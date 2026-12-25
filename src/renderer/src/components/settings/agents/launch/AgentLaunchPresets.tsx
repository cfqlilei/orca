import { useState } from 'react'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
  if (typeof editor === 'string') {
    return (
      <p className="text-sm text-muted-foreground">
        {editor === 'failed'
          ? '智能体启动配置读取失败，请刷新重试。'
          : '请更新远程服务后管理智能体启动配置。'}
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
    } finally {
      setSaving(false)
    }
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
        `${label(source)} 副本`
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
      title="智能体启动配置"
      wrapAction
      action={
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="xs"
            variant="outline"
            disabled={saving || !items.some((item) => item.hidden)}
            onClick={() => void setHidden(false)}
          >
            全部启用
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={saving || !items.some((item) => !item.hidden)}
            onClick={() => void setHidden(true)}
          >
            全部停用
          </Button>
          <Button
            disabled={saving}
            size="xs"
            variant="ghost"
            onClick={() => create({ id: initial.id, agent: initial.id })}
          >
            <Plus />
            新增智能体
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-4 py-2 text-xs text-muted-foreground">
        <span className="flex-1 pl-7">智能体名称</span>
        <span className="w-9 text-center">显示</span>
        <span className="w-24 text-center">操作</span>
      </div>
      <SettingsGroupScrollRows rowCount={items.length} label="智能体启动配置">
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
                aria-label={`显示 ${label(item)}`}
                disabled={saving}
                checked={!item.hidden}
                onCheckedChange={(shown) => void setHidden(!shown, item.id)}
              />
              <div className="flex w-24">
                <Action title="编辑" onClick={() => setEditor({ action: 'edit', item })}>
                  <Pencil />
                </Action>
                <Action title="复制" onClick={() => create(item)}>
                  <Copy />
                </Action>
                {item.id !== item.agent && (
                  <Action
                    title="删除"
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
                  ? '删除启动配置'
                  : editor.action === 'new'
                    ? '新增智能体'
                    : '编辑智能体'}
              </DialogTitle>
              <DialogDescription>
                {editor.action === 'delete'
                  ? `确认删除“${label(draft)}”？已启动的会话不受影响。`
                  : draft.id === draft.agent
                    ? label(draft)
                    : '启动参数独立保存，后续不会跟随基础智能体变更。'}
              </DialogDescription>
            </DialogHeader>
            {editor.action === 'delete' ? (
              <DialogFooter>
                <Button variant="outline" onClick={close}>
                  取消
                </Button>
                <Button
                  variant="destructive"
                  disabled={saving}
                  onClick={() =>
                    void save((current) => current.filter((item) => item.id !== draft.id))
                  }
                >
                  删除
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
                  显示名称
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
                  <SelectTrigger aria-label="基础智能体">
                    基础智能体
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
                  启动命令
                  <Input
                    variant="code"
                    value={draft.command ?? ''}
                    onChange={(event) =>
                      setEditor({ ...editor, item: { ...draft, command: event.target.value } })
                    }
                  />
                </label>
                <label className="space-y-1 text-sm">
                  启动参数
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
                    请检查启动命令和参数引号。
                  </p>
                )}
                {draft.args?.includes('--dangerously-skip-permissions') && (
                  <p className="text-sm text-destructive">该配置会跳过权限确认，仅用于可信环境。</p>
                )}
                <label className="flex items-center gap-2 text-sm">
                  显示
                  <Switch
                    checked={!draft.hidden}
                    onCheckedChange={(shown) =>
                      setEditor({ ...editor, item: { ...draft, hidden: !shown } })
                    }
                  />
                </label>
                <DialogFooter>
                  <Button variant="outline" onClick={close}>
                    取消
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
                    保存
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
