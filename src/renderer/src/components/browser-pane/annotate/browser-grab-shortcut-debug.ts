import type { BrowserChromeShortcutScope } from '../describe-page/browser-page-types'
import type { GrabIntent } from '../../../../../shared/browser/element-grab/browser-grab-types'

/** 记录抓取快捷键的命中情况与事件上下文，供排查误触发。 */
export function logGrabShortcut(
  e: KeyboardEvent,
  intent: GrabIntent | null,
  chromeShortcutScope: BrowserChromeShortcutScope
): void {
  // GRAB-DEBUG 临时插桩：记录命中/接近命中抓取和弦的按键详情，验证后删除
  if (intent !== null || e.key === 'c' || e.code === 'KeyC') {
    console.warn(
      '[GRAB-DEBUG] renderer chord keydown',
      JSON.stringify({
        intent,
        key: e.key,
        code: e.code,
        ctrl: e.ctrlKey,
        meta: e.metaKey,
        alt: e.altKey,
        shift: e.shiftKey,
        prevented: e.defaultPrevented,
        scope: chromeShortcutScope,
        at: Date.now()
      })
    )
  }
}
