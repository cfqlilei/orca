// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import type { HostProcessInspection } from '../../../../../../shared/terminal/pty/lifecycle/terminal-process-inspection'
import { toRemoteRuntimePtyId } from '../../../../../../shared/remote-runtime/remote-runtime-pty-id'
import {
  MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION,
  RUNTIME_PROTOCOL_VERSION
} from '../../../../../../shared/remote-runtime/protocol/protocol-version'
import { replaceRuntimeEnvironmentRevisions } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import * as terminalData from '@/runtime/hosted-terminals/streams/runtime-terminal-data-subscription'
import { useAppStore } from '@/store/index'
import { waitForAgentDraftInputReady } from './agent-draft-readiness'
import { pasteDraftWhenAgentReady } from './agent-paste-draft'

afterEach(() => {
  replaceRuntimeEnvironmentRevisions([])
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('never uses an idle title to paste a private draft into a replacement WSL parent', async () => {
  const host = { id: 'server', createdAt: 1, pairingRevision: 7 }
  replaceRuntimeEnvironmentRevisions([host])
  const ptyId = toRemoteRuntimePtyId('term_123', 'relayed-wsl:server:wsl%3AUbuntu')
  useAppStore.setState({
    ptyIdsByTabId: { tab: [ptyId] },
    runtimePaneTitlesByTabId: { tab: { 1: '✳ Claude Code' } }
  })
  const received = recordInput(false)
  const delivery = pasteDraftWhenAgentReady({
    tabId: 'tab',
    agent: 'claude',
    forcePaste: true,
    content: 'private draft'
  })
  replaceRuntimeEnvironmentRevisions([{ ...host, pairingRevision: 8 }], {
    retired: [],
    sameHost: [],
    pending: [{ id: host.id, fromRevision: 7 }]
  })
  expect(await delivery).toBe(false)
  expect(received).toEqual([])
})

type TestForeground = {
  processName?: string | null
  foregroundPgid?: number
  evidencePtyId?: string
  onInspect?: () => void
}

function recordInput(
  accepted: boolean,
  { processName = 'codex', foregroundPgid, evidencePtyId, onInspect }: TestForeground = {}
) {
  const received: string[] = []
  vi.stubGlobal('api', {
    runtimeEnvironments: {
      call: async ({
        method,
        params
      }: {
        method: string
        params: { text: string; terminal: string }
      }) => {
        if (method === 'terminal.inspectProcess') {
          onInspect?.()
          const process: HostProcessInspection = {
            foregroundProcess: processName,
            hasChildProcesses: true,
            foregroundProcessEvidence: {
              verdict: 'live',
              processName,
              authorityGeneration: 'server',
              observationEpoch: 1,
              capturedAgeMs: 0,
              ptyId: evidencePtyId ?? params.terminal,
              ptyIncarnationId: 'original',
              fence: {
                platform: 'posix',
                shellPid: 42,
                shellStartTime: '100',
                tty: '/dev/pts/1',
                foregroundPgid: foregroundPgid ?? (processName === 'bash' ? 42 : 43)
              }
            }
          }
          return { ok: true, result: { process } }
        }
        if (method === 'terminal.send') {
          received.push(params.terminal === 'term_123' ? params.text : 'unexpected target')
          return { ok: true, result: { send: { accepted } } }
        }
        return {
          ok: true,
          result: {
            runtimeProtocolVersion: RUNTIME_PROTOCOL_VERSION,
            minCompatibleRuntimeClientVersion: MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION
          }
        }
      }
    }
  })

  return received
}

// 全屏加载时已有输入提示，但尚无底栏或空闲报告。
const loading = '\x1b[?1049h\x1b[?2004h\x1b[?2026h\x1b[5;1H›\x1b[?25h\x1b[?2026l'
const ready = '\x1b]7501;state=idle:app=codex\x07'
const originalPty = toRemoteRuntimePtyId('term_123', 'server')
const additionalPty = toRemoteRuntimePtyId('term_456', 'server')
const annotation = '\x1b[200~Feedback\x1b[201~'

// 仅替换远端数据流，保留真实就绪扫描、归属判断、粘贴事务与回执处理。
function launchCodex({
  pending = true,
  accepted = true,
  ptyIds = [originalPty],
  controller = new AbortController(),
  ...foreground
}: TestForeground & {
  pending?: boolean
  accepted?: boolean
  ptyIds?: string[]
  controller?: AbortController
} = {}) {
  vi.useFakeTimers()
  const host = { id: 'server', createdAt: 1, pairingRevision: 7 }
  replaceRuntimeEnvironmentRevisions([host])
  useAppStore.setState({ ptyIdsByTabId: { tab: ptyIds } })
  const received = recordInput(accepted, foreground)
  let output!: (data: string) => void
  let stream!: terminalData.RuntimeTerminalDataSubscriptionOptions
  vi.spyOn(terminalData, 'subscribeToRuntimeTerminalData').mockImplementation(
    async (_, __, watch, options) => {
      output = watch
      stream = options ?? {}
      watch(loading)
      return () => {}
    }
  )
  const delivery = pasteDraftWhenAgentReady({
    tabId: 'tab',
    agent: 'codex',
    submit: true,
    content: 'Feedback',
    pendingAnnotation: pending ? controller.signal : undefined
  })
  return { controller, delivery, received, stream, output, host }
}

it.each([500, 45_000, 120_000])(
  'delivers one annotation when Codex is ready after %i ms',
  async (delay) => {
    const { received, stream, output, delivery } = launchCodex()
    await vi.advanceTimersByTimeAsync(delay)
    expect(received).toEqual([])
    expect(stream.signal?.aborted).toBe(false)
    output(ready)
    output(ready)
    await vi.advanceTimersByTimeAsync(3000)
    expect(await delivery).toBe(true)
    expect(stream.signal?.aborted).toBe(true)
    expect(received.filter((text) => text !== '\r')).toEqual([annotation])
    expect(received[1]).toBe('\r')
  }
)

it.each(['cancel', 'race', 'disconnect', 'end', 'error', 'removed', 'swapped', 'replaced'])(
  'ignores late Codex readiness after %s',
  async (reason) => {
    const { received, stream, output, delivery, controller, host } = launchCodex()
    await vi.advanceTimersByTimeAsync(100)
    switch (reason) {
      case 'race':
        output(ready)
        controller.abort()
        break
      case 'cancel':
        controller.abort()
        break
      case 'disconnect':
        stream.onTransportClose?.({ recoverable: true })
        break
      case 'end':
        stream.onEnd?.()
        break
      case 'error':
        stream.onError?.('unavailable')
        break
      case 'removed':
        useAppStore.setState({ ptyIdsByTabId: {} })
        break
      case 'swapped':
        useAppStore.setState({ ptyIdsByTabId: { tab: [additionalPty] } })
        break
      case 'replaced':
        replaceRuntimeEnvironmentRevisions([{ ...host, pairingRevision: 8 }], {
          retired: [],
          sameHost: [],
          pending: [{ id: host.id, fromRevision: 7 }]
        })
    }
    if (reason === 'removed' || reason === 'swapped' || reason === 'cancel') {
      await vi.advanceTimersByTimeAsync(0)
      expect(stream.signal?.aborted).toBe(true)
    }
    output(ready)
    await vi.advanceTimersByTimeAsync(3000)
    expect(received).toEqual([])
    expect(await delivery).toBe(false)
    expect(stream.signal?.aborted).toBe(true)
  }
)

it('does not submit a rejected Codex annotation', async () => {
  const { received, output, delivery } = launchCodex({ accepted: false })
  output(ready)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await delivery).toBe(false)
  expect(received).toEqual([annotation])
})

it('keeps the 20 second readiness limit for ordinary Codex launches', async () => {
  const { received, stream, output, delivery } = launchCodex({ pending: false })
  await vi.advanceTimersByTimeAsync(19_999)
  expect(stream.signal?.aborted).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(stream.signal?.aborted).toBe(true)
  output(ready)
  expect(await delivery).toBe(false)
  expect(received).toEqual([])
})

it('refuses an ambiguous initial Codex pane mapping', async () => {
  const { delivery, received, stream } = launchCodex({ ptyIds: [originalPty, additionalPty] })
  await vi.advanceTimersByTimeAsync(0)
  expect(stream).toBeUndefined()
  expect(await delivery).toBe(false)
  expect(received).toEqual([])
})

it('retains the original Codex pane when another pane appears first', async () => {
  const { delivery, received, output } = launchCodex()
  useAppStore.setState({ ptyIdsByTabId: { tab: [additionalPty, originalPty] } })
  output(ready)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await delivery).toBe(true)
  expect(received[0]).toBe(annotation)
})

// Ctrl+C 后 shell 仍持有原 PTY，重启的 Codex 不能继承上一进程的注释。
const commandEnd = '\x1b]133;D;130\x07'
const shellReturn = `\x1b[?2004l\x1b[?1049l${commandEnd}\x1b]133;A\x07\x1b[?2004h`

it.each(['split', 'combined'])('discards the old annotation on Codex exit (%s)', async (mode) => {
  const { received, stream, output, delivery } = launchCodex()
  if (mode === 'split') {
    for (const byte of shellReturn) {
      output(byte)
    }
    await vi.advanceTimersByTimeAsync(0)
    expect.soft(stream.signal?.aborted).toBe(true)
    output(loading + ready)
  } else {
    output(shellReturn + loading + ready)
  }
  await vi.advanceTimersByTimeAsync(3000)
  expect(received).toEqual([])
  expect(await delivery).toBe(false)
  expect(stream.signal?.aborted).toBe(true)
})

it.each([
  ['command end', commandEnd],
  ['paste toggle', '\x1b[?2004l\x1b[?2004h']
])('keeps the original Codex annotation pending on isolated %s', async (_, bytes) => {
  const { received, stream, output, delivery } = launchCodex()
  output(bytes)
  await vi.advanceTimersByTimeAsync(0)
  expect(stream.signal?.aborted).toBe(false)
  expect(received).toEqual([])
  output(ready)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await delivery).toBe(true)
  expect(received[0]).toBe(annotation)
})

it('rejects late Codex idle when the live foreground is already bash', async () => {
  const { received, output, delivery } = launchCodex({ processName: 'bash' })
  output(ready)
  await vi.advanceTimersByTimeAsync(3000)
  expect(received).toEqual([])
  expect(await delivery).toBe(false)
})

it.each([
  { processName: 'codex', foregroundPgid: 43, expected: true },
  { processName: 'claude', foregroundPgid: 43, expected: false },
  { processName: null, foregroundPgid: 43, expected: false },
  { processName: null, foregroundPgid: 42, expected: false },
  { processName: 'codex', evidencePtyId: 'term_456', expected: false }
])('checks live foreground identity before paste: %o', async ({ expected, ...foreground }) => {
  const { received, output, delivery } = launchCodex(foreground)
  output(ready)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await delivery).toBe(expected)
  expect(received.filter((text) => text !== '\r')).toEqual(expected ? [annotation] : [])
})

it('honors cancellation during the foreground inspection', async () => {
  const controller = new AbortController()
  const { received, output, delivery } = launchCodex({
    controller,
    onInspect: () => controller.abort()
  })
  output(ready)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await delivery).toBe(false)
  expect(received).toEqual([])
})

it.each(['cancelled', 'local', 'unbound'])(
  'drops %s annotation before subscribing',
  async (reason) => {
    const controller = new AbortController()
    if (reason === 'cancelled') {
      controller.abort()
    }
    const { received, delivery, stream } = launchCodex({
      controller,
      ptyIds: reason === 'local' ? ['local'] : reason === 'unbound' ? [] : [originalPty]
    })
    if (reason === 'unbound') {
      controller.abort()
    }
    expect(await delivery).toBe(false)
    expect(stream).toBeUndefined()
    expect(received).toEqual([])
  }
)

it('does not start an observer after its pending annotation was cancelled', async () => {
  const result = await waitForAgentDraftInputReady(
    originalPty,
    20_000,
    'codex-composer-prompt',
    undefined,
    AbortSignal.abort()
  )
  expect(result).toBeNull()
})
