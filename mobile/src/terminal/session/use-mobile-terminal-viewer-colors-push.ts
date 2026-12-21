import { useEffect, useMemo } from 'react'
import type { ConnectionState } from '../../transport/connection/connection-state'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { useMobileColorScheme } from '../../theme/use-mobile-color-scheme'
import { mobileTerminalViewAttributes } from '../preferences/mobile-terminal-theme'
import {
  createMobileTerminalViewerColorsPush,
  terminalViewerColorsSet
} from './mobile-terminal-viewer-colors-push'

/** Keeps the host's OSC replies on the phone palette while this session is connected. */
export function useMobileTerminalViewerColorsPush(args: {
  client: RpcClient | null | undefined
  connState: ConnectionState
}): void {
  const scheme = useMobileColorScheme()
  const push = useMemo(
    () =>
      createMobileTerminalViewerColorsPush((client: RpcClient, params) =>
        terminalViewerColorsSet.request(client, params)
      ),
    []
  )
  const connected = args.connState === 'connected' && Boolean(args.client)
  useEffect(() => {
    if (!connected || !args.client) {
      push.disconnect()
      return
    }
    push.push(args.client, mobileTerminalViewAttributes(scheme))
  }, [connected, args.client, push, scheme])
}
