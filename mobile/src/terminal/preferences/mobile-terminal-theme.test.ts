import { describe, expect, it } from 'vitest'
import { composeTerminalViewAttributes } from '../../../../src/shared/terminal/protocol/queries/terminal-view-attributes-from-theme'
import {
  createMobileTerminalThemeLookup,
  mobileTerminalColorQueryReplies,
  mobileTerminalCreateThemeParams,
  mobileTerminalThemeForScheme,
  mobileTerminalViewAttributes
} from './mobile-terminal-theme'

describe('mobile terminal theme', () => {
  it('follows the phone scheme with the default dark and light palettes', () => {
    const dark = mobileTerminalThemeForScheme('dark')
    expect(dark.mode).toBe('dark')
    expect(dark.theme.background).toBe('#282c34')
    expect(dark.theme.foreground).toBe('#ffffff')
    expect('minimumContrastRatio' in dark).toBe(false)

    const light = mobileTerminalThemeForScheme('light')
    expect(light.mode).toBe('light')
    expect(light.theme.background).toBe('#ffffff')
    expect(light.theme.foreground).toBe('#2e3434')
  })

  it('carries the host contrast ratio when provided', () => {
    expect(mobileTerminalThemeForScheme('light', 4.5).minimumContrastRatio).toBe(4.5)
  })

  it('derives view attributes and reply colors from the same palette', () => {
    const dark = mobileTerminalViewAttributes('dark')
    expect(dark.colorSchemeMode).toBe('dark')
    expect(dark.foreground).toEqual([255, 255, 255])
    expect(dark.background).toEqual([40, 44, 52])
    expect(dark.cursor).toEqual([255, 255, 255])
    expect(dark.cursorStyle).toBe('bar')
    expect(dark.cursorBlink).toBe(false)
    expect(dark.ansi).toHaveLength(256)
    expect(dark.ansi[1]).toEqual([204, 102, 102])

    const light = mobileTerminalViewAttributes('light')
    expect(light.colorSchemeMode).toBe('light')
    expect(light.foreground).toEqual([46, 52, 52])
    expect(light.background).toEqual([255, 255, 255])
    expect(light.ansi[1]).toEqual([204, 0, 0])

    expect(mobileTerminalColorQueryReplies('dark')).toEqual({
      foreground: '#ffffff',
      background: '#282c34'
    })
    expect(mobileTerminalCreateThemeParams('light')).toEqual({
      terminalColorQueryReplies: { foreground: '#2e3434', background: '#ffffff' },
      terminalViewAttributes: light
    })
  })

  it('keeps one theme object per contrast so repeated renders keep identity', () => {
    const lookup = createMobileTerminalThemeLookup('dark')
    const plain = lookup()
    expect(lookup()).toBe(plain)
    expect(lookup(undefined)).toBe(plain)
    const contrasted = lookup(4.5)
    expect(contrasted).toBe(lookup(4.5))
    expect(contrasted).not.toBe(plain)
    expect(createMobileTerminalThemeLookup('dark')(4.5)).not.toBe(contrasted)
  })

  it('falls back to parser defaults for invalid theme colors without throwing', () => {
    const attributes = composeTerminalViewAttributes(
      { foreground: 'not-a-color', background: 'also-invalid' },
      'dark',
      { terminalCursorStyle: 'bar', terminalCursorBlink: false }
    )
    expect(attributes.foreground).toEqual([255, 255, 255])
    expect(attributes.background).toEqual([0, 0, 0])
  })
})
