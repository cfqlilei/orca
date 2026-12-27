import { Copy, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** 内置智能体只允许编辑和复制。 */
export function AgentLaunchPresetActions({
  onEdit,
  onCopy,
  onDelete
}: {
  onEdit: () => void
  onCopy: () => void
  onDelete?: () => void
}) {
  const t = useTranslate()
  return (
    <div className="flex w-24">
      <Action title={t('settings.agents.presets.edit', 'Edit')} onClick={onEdit}>
        <Pencil />
      </Action>
      <Action title={t('settings.agents.presets.copy', 'Copy')} onClick={onCopy}>
        <Copy />
      </Action>
      {onDelete && (
        <Action
          title={t('settings.agents.presets.delete', 'Delete')}
          destructive
          onClick={onDelete}
        >
          <Trash2 />
        </Action>
      )}
    </div>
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
