import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import type { MobileDisplayMode } from '../mobile-terminal-model'
import type { TerminalWebViewHandle } from '../../webview/terminal-webview-contract'
import { terminalDisplayModeAdopter } from './terminal-stream-layout'
import { expect, it } from 'vitest'
import { mountFixture } from '../../../test-support/rpc-recording/react-mounting/recorder-fixture-shape'
import { useMobileSessionTerminalStreamDisplay as useDisplay } from './use-mobile-session-terminal-stream-display'

/** 模拟主机保留桌面模式，只有收到请求才会改变尺寸。 */
it('只接管当前终端，手选桌面模式在本次访问内优先于自动适配', async () => {
  const viewport = { cols: 44, rows: 28 }
  const ref = <T>(current: T) => ({ current })
  const requests: unknown[] = []
  const modes = new Map<string, MobileDisplayMode>([
    ['shell', 'desktop'],
    ['codex', 'desktop']
  ])
  const handles = ['shell', 'codex']
  let failedMeasure = false
  let measured = false
  let rejected = false
  const ready = ref(Promise.resolve())
  let display: ReturnType<typeof useDisplay>
  let root: ReactTestRenderer
  const scope = mountFixture<Parameters<typeof useDisplay>[0]>({
    client: {
      sendRequest: async (_method: string, args: unknown) => {
        requests.push(args)
        if (rejected) {
          throw new Error('请求被拒绝')
        }
        return { id: 'reply', ok: true as const, result: {} }
      }
    },
    worktreeId: 'a',
    connState: 'connected',
    activeHandleRef: ref('shell'),
    routeShownRef: ref(true),
    terminalModesRef: ref(modes),
    deviceTokenRef: ref('mobile'),
    viewportRef: ref(viewport),
    getTerminalPaneViewport: () => ({
      viewportRef: ref(measured ? viewport : null),
      viewportMeasuredRef: ref(measured),
      terminalFrameRef: ref({ width: 350, height: 500 })
    }),
    getTerminalRef: () =>
      mountFixture<TerminalWebViewHandle>({
        awaitReady: () => (failedMeasure ? Promise.reject(new Error('测量失败')) : ready.current),
        fitDimensions: () => viewport
      }),
    terminalUnsubsRef: ref(new Map(handles.map((h) => [h, () => {}]))),
    subscribeSeqRef: ref(new Map(handles.map((h) => [h, 1]))),
    subscribingHandlesRef: ref(new Set()),
    leaseOnlyHandlesRef: ref(new Set()),
    webReadyHandlesRef: ref(new Set(handles)),
    showNativeChat: false
  })
  function Screen({ handle }: { handle: string }) {
    display = useDisplay({
      ...scope,
      activeHandle: handle,
      terminalModes: new Map(scope.terminalModesRef.current),
      visibleTerminalHandles: [handle]
    })
    return null
  }
  async function open(handle: string, fresh = false) {
    scope.activeHandleRef.current = handle
    await act(async () => {
      const screen = createElement(Screen, { handle })
      if (fresh) {
        root?.unmount()
        root = create(screen)
      } else {
        root.update(screen)
      }
    })
  }
  const auto = (terminal: string) => ({
    terminal,
    mode: 'auto',
    client: { id: 'mobile', type: 'mobile' },
    viewport
  })
  await open('shell', true)
  await open('shell')
  expect(requests).toEqual([auto('shell')])
  scope.terminalModesRef.current.set('shell', 'phone')
  await open('shell')
  await act(async () => display.toggleDisplayMode('shell'))
  scope.terminalModesRef.current.set('shell', 'desktop')
  await open('codex')
  await open('shell')
  scope.connState = 'disconnected'
  await open('shell')
  scope.connState = 'connected'
  await open('shell')
  expect(requests.slice(1)).toEqual([
    { terminal: 'shell', mode: 'desktop', client: { id: 'mobile', type: 'mobile' } },
    auto('codex')
  ])
  let release!: () => void
  ready.current = new Promise<void>((resolve) => {
    release = resolve
  })
  await open('codex')
  await open('shell')
  await act(async () => release())
  expect(requests).toHaveLength(3)
  await open('shell', true)
  expect(requests.slice(3)).toEqual([auto('shell')])
  // 新建终端先激活，随后才收到订阅首帧。
  measured = true
  scope.subscribeSeqRef.current.set('claude', 1)
  scope.terminalUnsubsRef.current.set('claude', () => {})
  await open('claude')
  expect(requests).toHaveLength(4)
  modes.set('claude', 'desktop')
  rejected = true
  await open('claude')
  await open('claude')
  expect(requests.slice(4)).toEqual([auto('claude')])
  rejected = false
  scope.subscribeSeqRef.current.set('claude', 2)
  await open('claude')
  expect(requests.slice(5)).toEqual([auto('claude')])
  // 当前主机抢回尺寸后，不因被动刷新重复抢占。
  modes.set('claude', 'phone')
  await open('claude')
  modes.set('claude', 'desktop')
  await open('claude')
  expect(requests).toHaveLength(6)
  scope.routeShownRef.current = false
  await open('shell')
  expect(requests).toHaveLength(6)
  scope.routeShownRef.current = true
  failedMeasure = true
  measured = false
  await open('codex')
  expect(requests).toHaveLength(6)
  await act(async () => root.unmount())
})

it('新订阅首次回报相同桌面模式时仍通知适配，同一订阅的重复回报不再重绘', () => {
  const initial = new Map<string, MobileDisplayMode>([['shell', 'desktop']])
  let modes = initial
  const adopt = terminalDisplayModeAdopter(
    (update) => {
      modes = typeof update === 'function' ? update(modes) : update
    },
    'shell',
    { current: new Map() }
  )
  adopt('desktop')
  expect(modes).not.toBe(initial)
  const observed = modes
  adopt('desktop')
  expect(modes).toBe(observed)
})
