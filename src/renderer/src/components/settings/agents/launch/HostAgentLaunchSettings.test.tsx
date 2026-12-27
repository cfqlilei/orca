// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { projectAgentLaunchSettings } from '../../../../../../shared/agent-launch/choices/agent-launch-settings'
import { HostAgentLaunchSettings } from './HostAgentLaunchSettings'

const { read, write, rpc } = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), rpc: vi.fn() }))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: rpc }))
vi.mock('../../../../runtime/agent-launch-settings/agent-launch-settings-transport', () => ({
  readHostAgentLaunchSettings: read,
  mutateHostAgentLaunchSettings: write,
  hostAgentLaunchSettingsSource: () => ({}),
  hostSupportsAutoPermissions: () => false,
  hostSupportsNativeChatPermissions: () => false,
  hostSupportsOwnChatPermissions: () => false,
  hostSupportsLaunchChoices: () => false
}))
vi.mock('@/lib/agent-session/launch/inventory/useDetectedAgents', () => ({
  useDetectedAgents: () => ({ detectedIds: ['claude'] })
}))
vi.mock('@/lib/agent-session/launch/inventory/host-chat-program-acquisition', () => ({
  useChatProgramFacts: () => undefined
}))
vi.mock('./AgentLaunchSettingsLoading', () => ({ AgentLaunchSettingsLoading: () => null }))
vi.mock('./AgentLaunchDefaultsGroup', () => ({ AgentLaunchDefaultsGroup: () => null }))
vi.mock('./AgentDetectionCatalog', () => ({ AgentDetectionCatalog: () => <div>检测列表</div> }))
vi.mock('./AgentCatalogRow', () => ({ AgentCatalogRow: () => null }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const item = {
  id: 'custom',
  agent: 'claude' as const,
  name: '独立配置',
  command: 'cli',
  args: '--model m'
}
const settings = projectAgentLaunchSettings({ agentLaunchPresets: [item] }, 'linux')
function panel(id: string) {
  return (
    <TooltipProvider>
      <HostAgentLaunchSettings
        key={id}
        environmentId={id}
        pairingRevision={42}
        hostName={id}
        renderPermissions={() => null}
      />
    </TooltipProvider>
  )
}

it('授权快照保留完整命令，批量显隐后仍可保存，换主机不展示旧配置', async () => {
  read.mockResolvedValue(settings)
  rpc.mockResolvedValueOnce({ items: [item] }).mockResolvedValueOnce({ items: [] })
  write.mockResolvedValue(settings)
  const view = render(panel('one'))
  await screen.findByText('独立配置')
  expect(rpc).toHaveBeenCalledWith(
    { kind: 'environment', environmentId: 'one' },
    'settings.getAgentLaunchPresets',
    undefined,
    expect.objectContaining({ expectedEnvironmentPairingRevision: 42 })
  )
  fireEvent.click(screen.getByText('Disable all'))
  const hidden = { ...item, hidden: true }
  await waitFor(() =>
    expect(write).toHaveBeenCalledWith(
      { environmentId: 'one', pairingRevision: 42 },
      { type: 'presets', expected: [item], items: [{ ...item, hidden: true }] },
      expect.anything()
    )
  )
  fireEvent.click(screen.getByText('Enable all'))
  await waitFor(() =>
    expect(write).toHaveBeenLastCalledWith(
      expect.anything(),
      { type: 'presets', expected: [hidden], items: [{ ...item, hidden: false }] },
      expect.anything()
    )
  )
  view.rerender(panel('two'))
  await screen.findByText('Agent launch presets')
  expect(screen.queryByText('独立配置')).toBeNull()
})

it('旧服务不请求完整命令，授权失败仍可使用基础设置', async () => {
  read
    .mockResolvedValueOnce({ ...settings, presetsSupported: undefined })
    .mockResolvedValueOnce(settings)
  const view = render(panel('old'))
  await screen.findByText(/Update the remote service/)
  expect(rpc).not.toHaveBeenCalled()
  rpc.mockRejectedValueOnce(new Error('denied'))
  view.rerender(panel('denied'))
  await screen.findByText(/Could not load agent launch presets/)
  expect(screen.getByText('检测列表')).toBeTruthy()
  expect(screen.queryByText('独立配置')).toBeNull()
})

it('保存失败保留编辑中的启动命令，重试成功后关闭', async () => {
  read.mockResolvedValue(settings)
  rpc.mockResolvedValueOnce({ items: [item] })
  write.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce(settings)
  render(panel('one'))
  await screen.findByText('独立配置')
  fireEvent.click(screen.getAllByLabelText('Edit')[0])
  const input = await screen.findByDisplayValue('cli')
  fireEvent.change(input, { target: { value: 'other-cli' } })
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() => expect(write).toHaveBeenCalledTimes(1))
  expect(screen.getByDisplayValue('other-cli')).toBeTruthy()
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() => expect(screen.queryByDisplayValue('other-cli')).toBeNull())
})
