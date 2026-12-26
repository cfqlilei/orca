import type { RuntimeMobileTerminalTheme } from '../../../../src/shared/remote-runtime/session-graph/runtime-mobile-session-tab-contracts'
import type { TerminalOscColorQueryReplyColors } from '../../../../src/shared/terminal/protocol/queries/terminal-osc-color-reply'
import {
  terminalViewColorQueryReplyColors,
  type TerminalViewAttributes
} from '../../../../src/shared/terminal/protocol/queries/terminal-view-attributes'
import { composeTerminalViewAttributes } from '../../../../src/shared/terminal/protocol/queries/terminal-view-attributes-from-theme'
import { TERMINAL_THEME_CATALOG } from '../../../../src/shared/terminal-themes/terminal-theme-catalog'
import {
  DEFAULT_TERMINAL_THEME_DARK,
  DEFAULT_TERMINAL_THEME_LIGHT
} from '../../../../src/shared/terminal-themes/terminal-theme-defaults'
import {
  resolveMobileTerminalTheme,
  type MobileTerminalThemeSettings
} from '../../../../src/shared/terminal-themes/mobile-terminal-theme'
import { MOBILE_TERMINAL_CARET_OPTIONS } from '../terminal-webview-html/theme'
import type { MobileColorScheme } from '../../theme/mobile-theme'

const PHONE_TERMINAL_THEME_SETTINGS: MobileTerminalThemeSettings = {
  theme: 'system',
  terminalThemeDark: DEFAULT_TERMINAL_THEME_DARK,
  terminalThemeLight: DEFAULT_TERMINAL_THEME_LIGHT,
  terminalUseSeparateLightTheme: true,
  terminalCustomThemes: [],
  terminalPluginPalettes: []
}

const MOBILE_TERMINAL_ATTRIBUTE_SETTINGS = {
  terminalCursorStyle: MOBILE_TERMINAL_CARET_OPTIONS.cursorStyle,
  terminalCursorBlink: MOBILE_TERMINAL_CARET_OPTIONS.cursorBlink
}

export type MobileTerminalCreateThemeParams = {
  terminalColorQueryReplies: Required<TerminalOscColorQueryReplyColors>
  terminalViewAttributes: TerminalViewAttributes
}

// Keep the phone readable in its default dark palette if the catalog cannot resolve a slot theme.
function fallbackDarkTerminalTheme(): RuntimeMobileTerminalTheme {
  const theme: Record<string, string> = {}
  for (const [key, value] of Object.entries(
    TERMINAL_THEME_CATALOG[DEFAULT_TERMINAL_THEME_DARK] ?? {}
  )) {
    if (typeof value === 'string') {
      theme[key] = value
    }
  }
  return { mode: 'dark', theme }
}

/** The terminal palette the phone paints for its current appearance, independent of host theme settings. */
export function mobileTerminalThemeForScheme(
  scheme: MobileColorScheme,
  minimumContrastRatio?: number
): RuntimeMobileTerminalTheme {
  const resolved = resolveMobileTerminalTheme(PHONE_TERMINAL_THEME_SETTINGS, scheme === 'dark')
  const { minimumContrastRatio: _hostContrast, ...base } = resolved ?? fallbackDarkTerminalTheme()
  return {
    ...base,
    ...(minimumContrastRatio !== undefined ? { minimumContrastRatio } : {})
  }
}

/** Stable theme objects for one scheme, keyed by contrast, so panes do not re-send set-theme each render. */
export function createMobileTerminalThemeLookup(
  scheme: MobileColorScheme
): (minimumContrastRatio?: number) => RuntimeMobileTerminalTheme {
  const themes = new Map<number | undefined, RuntimeMobileTerminalTheme>()
  return (minimumContrastRatio) => {
    let theme = themes.get(minimumContrastRatio)
    if (!theme) {
      theme = mobileTerminalThemeForScheme(scheme, minimumContrastRatio)
      themes.set(minimumContrastRatio, theme)
    }
    return theme
  }
}

/** OSC 10/11/4/12 and ?996n attributes matching the phone's displayed terminal palette. */
export function mobileTerminalViewAttributes(scheme: MobileColorScheme): TerminalViewAttributes {
  return composeTerminalViewAttributes(
    mobileTerminalThemeForScheme(scheme).theme,
    scheme,
    MOBILE_TERMINAL_ATTRIBUTE_SETTINGS
  )
}

/** OSC 10/11 reply colors for terminal.setViewerColors and creation pinning. */
export function mobileTerminalColorQueryReplies(
  scheme: MobileColorScheme
): Required<TerminalOscColorQueryReplyColors> {
  return terminalViewColorQueryReplyColors(mobileTerminalViewAttributes(scheme))
}

/** Launcher theme fields attached to mobile terminal and agent creation requests. */
export function mobileTerminalCreateThemeParams(
  scheme: MobileColorScheme
): MobileTerminalCreateThemeParams {
  const terminalViewAttributes = mobileTerminalViewAttributes(scheme)
  return {
    terminalColorQueryReplies: terminalViewColorQueryReplyColors(terminalViewAttributes),
    terminalViewAttributes
  }
}
