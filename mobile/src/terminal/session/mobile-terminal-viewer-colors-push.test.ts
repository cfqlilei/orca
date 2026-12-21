import { describe, expect, it } from 'vitest'
import type { RpcResponse } from '../../transport/rpc/rpc-wire-types'
import {
  TERMINAL_VIEW_ANSI_COLOR_COUNT,
  type TerminalViewAttributes
} from '../../../../src/shared/terminal/protocol/queries/terminal-view-attributes'
import {
  createMobileTerminalViewerColorsPush,
  type MobileTerminalViewerColorsParams
} from './mobile-terminal-viewer-colors-push'

function makeAttributes(
  mode: 'dark' | 'light',
  foreground: [number, number, number],
  background: [number, number, number]
): TerminalViewAttributes {
  return {
    foreground,
    background,
    cursor: foreground,
    ansi: Array.from({ length: TERMINAL_VIEW_ANSI_COLOR_COUNT }, () => [0, 0, 0]),
    colorSchemeMode: mode,
    cursorStyle: 'bar',
    cursorBlink: false
  }
}

const DARK = makeAttributes('dark', [255, 255, 255], [40, 44, 52])
const LIGHT = makeAttributes('light', [46, 52, 52], [255, 255, 255])
const OK: RpcResponse = { id: 'rpc', ok: true, result: { applied: true } }
const REFUSAL = (code: string): RpcResponse => ({
  id: 'rpc',
  ok: false,
  error: { code, message: code }
})

describe('mobile terminal viewer colors push', () => {
  it('pushes matching reply colors once per attribute change and again after reconnect or client change', () => {
    const sent: { client: string; params: MobileTerminalViewerColorsParams }[] = []
    const push = createMobileTerminalViewerColorsPush((client: string, params) => {
      sent.push({ client, params })
      return Promise.resolve(OK)
    })

    push.push('client-a', DARK)
    push.push('client-a', DARK)
    expect(sent).toEqual([
      {
        client: 'client-a',
        params: {
          colors: { foreground: '#ffffff', background: '#282c34' },
          attributes: DARK
        }
      }
    ])

    push.push('client-a', LIGHT)
    expect(sent).toHaveLength(2)

    push.disconnect()
    push.push('client-a', LIGHT)
    expect(sent).toHaveLength(3)

    push.push('client-b', DARK)
    expect(sent).toHaveLength(4)
    expect(sent[3].client).toBe('client-b')
  })

  it.each(['method_not_found', 'forbidden'])(
    'stops retrying on %s refusals until a new connection starts',
    async (code) => {
      const sent: MobileTerminalViewerColorsParams[] = []
      const push = createMobileTerminalViewerColorsPush(
        async (_client: string, params: MobileTerminalViewerColorsParams) => {
          sent.push(params)
          return REFUSAL(code)
        }
      )

      push.push('client-a', DARK)
      await Promise.resolve()
      push.push('client-a', DARK)
      push.push('client-a', LIGHT)
      expect(sent).toHaveLength(1)

      push.disconnect()
      push.push('client-a', DARK)
      expect(sent).toHaveLength(2)
    }
  )

  it('swallows transport rejections and retries only after reconnect', async () => {
    const sent: MobileTerminalViewerColorsParams[] = []
    const push = createMobileTerminalViewerColorsPush(
      async (_client: string, params: MobileTerminalViewerColorsParams) => {
        sent.push(params)
        throw new Error('offline')
      }
    )

    push.push('client-a', DARK)
    await Promise.resolve()
    push.push('client-a', DARK)
    expect(sent).toHaveLength(1)

    push.disconnect()
    push.push('client-a', DARK)
    expect(sent).toHaveLength(2)
  })
})
