import { useRef, useCallback, useEffect, useMemo } from 'react'
import { recomputeOn } from '../../../hooks/recompute-on'
import { terminalDisplayModeSet } from '../mobile-session-terminal-operations'
import { useMobileNativeChatTerminalStream } from '../../../session/native-chat/conversation/use-mobile-native-chat-terminal-stream'
import type { MobileSessionTerminalSubscriptionModel } from './use-mobile-session-terminal-subscription'

type MobileSessionTerminalStreamDisplayScope = Pick<
  MobileSessionTerminalSubscriptionModel,
  | 'client'
  | 'hostId'
  | 'worktreeId'
  | 'connState'
  | 'visibleTerminalHandles'
  | 'getTerminalRef'
  | 'activeHandleRef'
  | 'routeShownRef'
  | 'subscribeSeqRef'
  | 'terminalModesRef'
  | 'activeHandle'
  | 'coveredStreamRevision'
  | 'terminalModes'
  | 'deviceTokenRef'
  | 'viewportRef'
  | 'getTerminalPaneViewport'
  | 'terminalUnsubsRef'
  | 'subscribingHandlesRef'
  | 'leaseOnlyHandlesRef'
  | 'webReadyHandlesRef'
  | 'activeSessionTab'
  | 'nativeChatInputLeaseReady'
  | 'showNativeChat'
  | 'unsubscribeTerminal'
  | 'subscribeToTerminal'
>

export function useMobileSessionTerminalStreamDisplay(
  scope: MobileSessionTerminalStreamDisplayScope
) {
  const {
    client,
    hostId,
    worktreeId,
    connState,
    visibleTerminalHandles,
    getTerminalRef,
    activeHandleRef,
    routeShownRef,
    subscribeSeqRef,
    terminalModesRef,
    activeHandle,
    coveredStreamRevision,
    terminalModes,
    deviceTokenRef,
    viewportRef,
    getTerminalPaneViewport,
    terminalUnsubsRef,
    subscribingHandlesRef,
    leaseOnlyHandlesRef,
    webReadyHandlesRef,
    activeSessionTab,
    nativeChatInputLeaseReady,
    showNativeChat,
    unsubscribeTerminal,
    subscribeToTerminal
  } = scope
  const nativeChatStream = useMobileNativeChatTerminalStream({
    showNativeChat,
    activeHandle,
    activeTabType: activeSessionTab?.type ?? null,
    leaseReady: nativeChatInputLeaseReady,
    streamRevision: coveredStreamRevision,
    subscriptionsRef: terminalUnsubsRef,
    subscribingRef: subscribingHandlesRef,
    leaseOnlyRef: leaseOnlyHandlesRef,
    webReadyRef: webReadyHandlesRef,
    subscribe: subscribeToTerminal,
    unsubscribe: unsubscribeTerminal
  })

  // 用户选择只在当前工作树访问内有效，断线及切换页签不清除。
  const desktopHandles = useMemo(
    () => recomputeOn([hostId, worktreeId], () => new Set<string>()),
    [hostId, worktreeId]
  )
  // 跟随终端清单删除已关闭的句柄，临时退订不清除选择。
  useEffect(() => {
    for (const handle of desktopHandles) {
      if (!terminalModes.has(handle)) {
        desktopHandles.delete(handle)
      }
    }
  }, [desktopHandles, terminalModes])
  const toggleInFlightRef = useRef<Set<string>>(new Set())
  const requestDisplayMode = useCallback(
    async (
      handle: string,
      next: 'auto' | 'desktop',
      viewport?: { cols: number; rows: number } | null
    ) => {
      if (!client || toggleInFlightRef.current.has(handle)) {
        return
      }
      toggleInFlightRef.current.add(handle)
      try {
        const reply = await terminalDisplayModeSet.request(
          client,
          {
            terminal: handle,
            mode: next,
            ...(deviceTokenRef.current
              ? { client: { id: deviceTokenRef.current, type: 'mobile' as const } }
              : {}),
            ...(viewport && next === 'auto' ? { viewport } : {})
          },
          { failWhenDisconnected: true }
        )
        if (terminalDisplayModeSet.interpret(reply).accepted) {
          if (next === 'desktop') {
            desktopHandles.add(handle)
          } else {
            desktopHandles.delete(handle)
          }
        }
      } catch {
        // 请求失败时保留主机实际状态和上次成功的选择。
      } finally {
        toggleInFlightRef.current.delete(handle)
      }
    },
    [client, desktopHandles, deviceTokenRef]
  )
  const toggleDisplayMode = useCallback(
    (handle: string) =>
      requestDisplayMode(
        handle,
        terminalModes.get(handle) === 'desktop' ? 'auto' : 'desktop',
        getTerminalPaneViewport?.(handle).viewportRef.current ?? viewportRef.current
      ),
    [requestDisplayMode, terminalModes, getTerminalPaneViewport, viewportRef]
  )

  // 仅在激活时处理订阅初始模式，不反复抢回随后由电脑接管的终端。
  const active =
    activeHandle &&
    !showNativeChat &&
    connState === 'connected' &&
    visibleTerminalHandles.includes(activeHandle)
      ? activeHandle
      : null
  const applied = useRef<{ handle: string; seq: number } | null>(null)
  useEffect(() => {
    if (!active || applied.current?.handle !== active) {
      applied.current = null
    }
    if (
      !active ||
      !terminalUnsubsRef.current.has(active) ||
      leaseOnlyHandlesRef.current.has(active)
    ) {
      return
    }
    const seq = subscribeSeqRef.current.get(active)
    const mode = terminalModesRef.current.get(active)
    if (seq === undefined || !mode || applied.current?.seq === seq) {
      return
    }
    if (mode !== 'desktop' || desktopHandles.has(active) || toggleInFlightRef.current.has(active)) {
      applied.current = { handle: active, seq }
      return
    }
    const ref = getTerminalRef(active)
    if (!ref) {
      return
    }
    let cancelled = false
    const fit = async () => {
      const pane = getTerminalPaneViewport(active)
      if (!pane.viewportMeasuredRef.current) {
        try {
          await ref.awaitReady()
        } catch {
          // 文档已失效时不要用旧尺寸请求接管。
          return
        }
      }
      if (
        cancelled ||
        activeHandleRef.current !== active ||
        !routeShownRef.current ||
        subscribeSeqRef.current.get(active) !== seq ||
        terminalModesRef.current.get(active) !== 'desktop' ||
        desktopHandles.has(active) ||
        toggleInFlightRef.current.has(active)
      ) {
        return
      }
      const frame = pane.terminalFrameRef.current
      const viewport = pane.viewportMeasuredRef.current
        ? pane.viewportRef.current
        : frame && ref.fitDimensions(frame)
      if (viewport) {
        applied.current = { handle: active, seq }
        await requestDisplayMode(active, 'auto', viewport)
      }
    }
    void fit()
    return () => {
      cancelled = true
    }
  }, [
    active,
    terminalModes,
    requestDisplayMode,
    desktopHandles,
    getTerminalRef,
    getTerminalPaneViewport,
    activeHandleRef,
    routeShownRef,
    subscribeSeqRef,
    terminalModesRef,
    terminalUnsubsRef,
    leaseOnlyHandlesRef
  ])
  return {
    nativeChatStream,
    toggleInFlightRef,
    toggleDisplayMode
  }
}

export type MobileSessionTerminalStreamDisplayModel = MobileSessionTerminalSubscriptionModel &
  ReturnType<typeof useMobileSessionTerminalStreamDisplay>
