import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { structuredAgentLabel } from '../structured-agent-session-launch-label'
import { copyAgentLaunchPrompt } from './copy-agent-launch-prompt'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'

export function notifyAgentLaunchPromptNotSent(agent: TuiAgent, content?: string): void {
  const message = translate(
    'agentLaunch.terminalPromptFailed',
    'Orca opened a terminal for {{value0}}, but could not pass it your prompt. Send the prompt in that terminal.',
    { value0: structuredAgentLabel(agent) }
  )
  if (content === undefined) {
    toast.error(message)
    return
  }
  toast.error(message, {
    action: {
      label: translate('components.agentSessionContinuation.copyPrompt', 'Copy prompt'),
      onClick: () => {
        void copyAgentLaunchPrompt(content)
      }
    }
  })
}

// 2026-12-27 陈凤庆：慢启动时保持注释占用，写入开始后不再接受取消。
export function waitForCodexAnnotation() {
  const controller = new AbortController()
  let waiting = true
  const toastId = toast.loading(
    translate('components.native-chat.status.waitingFor', 'Waiting for {{agent}}…', {
      agent: 'Codex'
    }),
    {
      dismissible: false,
      closeButton: false,
      action: {
        label: translate('common.cancel', 'Cancel'),
        onClick: () => {
          if (waiting) {
            controller.abort()
          }
        }
      }
    }
  )
  const dismiss = (): void => {
    if (waiting) {
      waiting = false
      toast.dismiss(toastId)
    }
  }
  return { signal: controller.signal, dismiss }
}
