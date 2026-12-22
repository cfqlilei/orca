import { useState } from 'react'
import type { AgentLaunchPolicy } from '../../session/agent-launch/mobile-new-tab-settings-operations'
import type { WorkspaceAgentPick } from '../../new-workspace/creation/workspace-agent-selection'

/** 将任务工作区的选中配置与宿主检测结果一起管理。 */
export function useWorkspaceAgentState() {
  const [workspaceAgentPick, setWorkspaceAgent] = useState<WorkspaceAgentPick | null>(null)
  const workspaceAgent =
    workspaceAgentPick && typeof workspaceAgentPick === 'object'
      ? workspaceAgentPick.id
      : workspaceAgentPick
  const [workspaceAgentOverridden, setWorkspaceAgentOverridden] = useState(false)
  const [workspaceAgentPolicy, setWorkspaceAgentPolicy] = useState<AgentLaunchPolicy | null>(null)
  const [workspaceDetectedAgentIds, setWorkspaceDetectedAgentIds] = useState<Set<string> | null>(
    null
  )
  return {
    workspaceAgent,
    workspaceAgentPick,
    setWorkspaceAgent,
    workspaceAgentOverridden,
    setWorkspaceAgentOverridden,
    workspaceAgentPolicy,
    setWorkspaceAgentPolicy,
    workspaceDetectedAgentIds,
    setWorkspaceDetectedAgentIds
  }
}
