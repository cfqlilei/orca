import { admitWindowSpawnColors } from '../ipc/pty/ipc/spawn-options'
import { windowTabStartOptions } from '../runtime/terminal/launch/window-tab-start-inputs'
import {
  _resetTerminalViewAttributesForTest,
  admitPairedCreateColors,
  getTerminalViewerColors,
  setTerminalViewAttributes
} from '../runtime/terminal/view/terminal-view-attribute-store'
import { getStartupTerminalIngressIntent } from '../ipc/pty/host-env/terminal-startup-color-query-replies'
import { PtyStartupIngress } from '../../shared/terminal/pty/ingress/pty-startup-ingress'
import { composeTerminalViewAttributes } from '../../shared/terminal/protocol/queries/terminal-view-attributes-from-theme'
import { describe, expect, it, vi } from 'vitest'
import { AgentHookServer } from '../agent-hooks/server/agent-hook-server'
import { StatsCollector } from '../stats/collector'
import { partialRuntimeStore } from '../runtime/construction/test-context/runtime-store-partial-fixture'
import {
  attachSharedRuntimeHostPorts,
  createSharedOrcaRuntime
} from './shared-runtime-construction'

function makeStore() {
  return partialRuntimeStore({
    getSettings: () => ({})
  })
}

describe('shared-runtime-construction', () => {
  it('skips the desktop appearance subscription for a headless server', () => {
    const store = makeStore()
    const hookServer = new AgentHookServer()
    const themeListeners: (() => void)[] = []
    const prefersDark = vi.fn(() => false)
    const desktopHost = {
      headlessServer: true,
      systemAppearance: {
        prefersDark,
        onUpdated: (changed: () => void) => {
          themeListeners.push(changed)
        }
      }
    }

    const { runtime } = createSharedOrcaRuntime({
      store,
      stats: new StatsCollector(),
      agentHookServer: hookServer,
      desktopHost
    })
    attachSharedRuntimeHostPorts(runtime, { desktopHost })

    expect(themeListeners).toHaveLength(0)
    expect(prefersDark).not.toHaveBeenCalled()
  })
})

it('pins first-frame appearance replies to the paired launcher without recoloring desktop terminals', () => {
  const host = { foreground: '#000000', background: '#ffffff' }
  const phone = {
    foreground: '#ffffff',
    background: '#282c34',
    cursor: '#112233',
    black: '#123456'
  }
  const settings = { terminalCursorStyle: 'bar' as const, terminalCursorBlink: false }
  const replies: string[] = []
  function open(options: ReturnType<typeof windowTabStartOptions>) {
    const pin = admitPairedCreateColors(
      options.terminalColorQueryReplies,
      options.terminalViewAttributes
    )
    return new PtyStartupIngress({
      ownerBackend: 'posix-pty',
      intent: getStartupTerminalIngressIntent({ terminalColorQueryReplies: host, ...pin }),
      resolveHostColors: getTerminalViewerColors,
      write: (data) => replies.push(data),
      onEmission: () => {}
    })
  }
  try {
    setTerminalViewAttributes(composeTerminalViewAttributes(host, 'light', settings))
    const desktop = open(windowTabStartOptions({}))
    const pairedTheme = windowTabStartOptions({
      terminalColorQueryReplies: { foreground: phone.foreground, background: phone.background },
      terminalViewAttributes: composeTerminalViewAttributes(phone, 'dark', settings)
    })
    const paired = open(pairedTheme)
    const pin = admitWindowSpawnColors({ pairedTheme }, false)
    expect(pin.launcherColorQueryReplies).toEqual({ foreground: '#ffffff', background: '#282c34' })
    expect(pin.launcherViewAttributes?.cursor).toEqual([17, 34, 51])
    expect(admitWindowSpawnColors({ pairedTheme, sessionId: 'old' }, false)).toEqual({})
    expect(admitWindowSpawnColors({ pairedTheme, attachOnlyView: true }, false)).toEqual({})
    expect(
      admitWindowSpawnColors({ pairedTheme, spawnIntent: 'automatic-restore' }, false)
    ).toEqual({})
    expect(admitWindowSpawnColors({ pairedTheme }, true)).toEqual({})
    expect(
      admitWindowSpawnColors(
        { pairedTheme: { terminalColorQueryReplies: { background: 'bad' } } },
        false
      )
    ).toEqual({})
    expect(
      admitWindowSpawnColors(
        { pairedTheme: { ...pairedTheme, terminalColorQueryReplies: host } },
        false
      ).launcherViewAttributes
    ).toBeUndefined()
    paired.accept('\x1b]11;?\x07\x1b]10;?\x07\x1b]12;?\x07\x1b]4;0;?\x07\x1b[?996n')
    desktop.accept('\x1b]11;?\x07')
    expect(replies).toEqual([
      '\x1b]11;rgb:2828/2c2c/3434\x1b\\',
      '\x1b]10;rgb:ffff/ffff/ffff\x1b\\',
      '\x1b]12;rgb:1111/2222/3333\x1b\\',
      '\x1b]4;0;rgb:1212/3434/5656\x1b\\',
      '\x1b[?997;1n',
      '\x1b]11;rgb:ffff/ffff/ffff\x1b\\'
    ])
  } finally {
    _resetTerminalViewAttributesForTest()
  }
})
