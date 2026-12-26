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
import { useTranslate } from '@/i18n/use-translate'
import {
  getAgentCatalog,
  getAgentLabel,
  type AgentCatalogEntry
} from '@/lib/agent-catalog/agent-catalog'
import {
  isValidAgentLaunchPresetCommand,
  type AgentLaunchPreset
} from '../../../../../../shared/agent-launch/choices/agent-launch-presets'
import { AgentCatalogRow, type AgentCatalogRowProps } from './AgentCatalogRow'

export type Editor = { action: 'new' | 'edit' | 'delete'; item: AgentLaunchPreset }
export type SavePresets = (
  change: (items: AgentLaunchPreset[]) => AgentLaunchPreset[]
) => Promise<void>
export type PresetRows = {
  installed: AgentCatalogEntry[]
  rowProps: (agent: AgentCatalogEntry, installed: boolean) => AgentCatalogRowProps
}

type EditorProps = {
  editor: Editor
  setEditor: (next?: Editor) => void
  create: (source: AgentLaunchPreset) => void
  save: SavePresets
  saving: boolean
}

/** 内置项复用宿主设置，独立副本只编辑自己的命令和参数。 */
export function AgentLaunchPresetDialog({
  installed,
  rowProps,
  ...fields
}: PresetRows & EditorProps) {
  const { editor, setEditor, save, saving } = fields
  const t = useTranslate()
  const draft = editor.item
  const catalog = getAgentCatalog()
  const base = catalog.find((entry) => entry.id === draft.agent)
  if (!base) {
    return null
  }
  const close = () => setEditor(undefined)
  const name = draft.name ?? getAgentLabel(draft.agent)
  return (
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
                  'settings.agents.presets.deleteDescription',
                  'Delete “{{name}}”? Running sessions won’t be affected.',
                  { name }
                )
              : draft.id === draft.agent
                ? name
                : t(
                    'settings.agents.presets.description',
                    'Launch arguments are saved separately. Changes to the base agent won’t affect this preset.'
                  )}
          </DialogDescription>
        </DialogHeader>
        {editor.action === 'delete' ? (
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={() => void save((current) => current.filter((item) => item.id !== draft.id))}
            >
              {t('common.delete', 'Delete')}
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
          <PresetFields {...fields} />
        )}
      </DialogContent>
    </Dialog>
  )
}

/** 提交前校验命令，新副本紧跟基础智能体，编辑已有项时保留位置。 */
function PresetFields({ editor, setEditor, create, save, saving }: EditorProps) {
  const t = useTranslate()
  const baseAgent = t('settings.agents.presets.baseAgent', 'Base agent')
  const draft = editor.item
  const catalog = getAgentCatalog()
  const validCommand = isValidAgentLaunchPresetCommand(
    draft.command?.trim() ?? '',
    draft.args ?? ''
  )
  const close = () => setEditor(undefined)
  const change = (item: AgentLaunchPreset) =>
    save((current) => current.map((row) => (row.id === item.id ? item : row)))
  return (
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
        value={draft.agent}
        onValueChange={(id) => {
          const selected = catalog.find((entry) => entry.id === id)
          if (selected) {
            create({ id: selected.id, agent: selected.id })
          }
        }}
      >
        <SelectTrigger aria-label={baseAgent}>
          {baseAgent}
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
        {t('settings.agents.presets.arguments', 'Launch arguments')}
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
            'settings.agents.presets.invalidCommand',
            'Check the launch command and the quotes in its arguments.'
          )}
        </p>
      )}
      {draft.args?.includes('--dangerously-skip-permissions') && (
        <p className="text-sm text-destructive">
          {t(
            'settings.agents.presets.skipPermissions',
            'This preset skips permission prompts. Use it only in trusted environments.'
          )}
        </p>
      )}
      <label className="flex items-center gap-2 text-sm">
        {t('settings.agents.presets.show', 'Show')}
        <Switch
          checked={!draft.hidden}
          onCheckedChange={(shown) => setEditor({ ...editor, item: { ...draft, hidden: !shown } })}
        />
      </label>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          {t('common.cancel', 'Cancel')}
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
                  current.toSpliced(current.findIndex((row) => row.id === draft.agent) + 1, 0, item)
                )
              : change(item))
          }}
        >
          {t('common.save', 'Save')}
        </Button>
      </DialogFooter>
    </>
  )
}
