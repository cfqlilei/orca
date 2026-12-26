import type { TerminalOscColorQueryReplyColors } from '../protocol/queries/terminal-osc-color-reply'

export type MobileTerminalThemeOptions = {
  terminalColorQueryReplies?: TerminalOscColorQueryReplyColors
  /** 由主进程校验调色板和前背景色是否一致。 */
  terminalViewAttributes?: unknown
}

/** 仅透传手机提供的颜色和终端属性，旧客户端继续使用主机主题。 */
export function mobileTerminalThemeOptions(
  opts: MobileTerminalThemeOptions
): MobileTerminalThemeOptions {
  return {
    ...(opts.terminalColorQueryReplies
      ? { terminalColorQueryReplies: opts.terminalColorQueryReplies }
      : {}),
    ...(opts.terminalViewAttributes !== undefined
      ? { terminalViewAttributes: opts.terminalViewAttributes }
      : {})
  }
}
