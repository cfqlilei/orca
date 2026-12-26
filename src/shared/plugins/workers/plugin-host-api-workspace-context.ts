import { z } from 'zod'
import { ALL_SURFACES, spec } from './plugin-host-method-spec'
import {
  PLUGIN_HOST_TEXT_MAX_LENGTH,
  pluginWorkspaceIdSchema
} from './plugin-host-api-workspace-methods'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const PLUGIN_WORKSPACE_TERMINAL_LIMIT = 50
export const PLUGIN_WORKSPACE_LABEL_MAX_LENGTH = 512
export const PLUGIN_TERMINAL_ID_MAX_LENGTH = 1024

/** 聚焦工作区读取结果，事件另行排除路径字段。 */
export const pluginWorkspaceContextSchema = lazyZodSchema(() =>
  z
    .object({
      /** The id `workspace.list` gives this workspace, which every workspace method takes: its
       *  `identity:` or `folder:` id, or for a workspace with no identity its raw id, which embeds
       *  its path and so reaches workers only, never panels or editors. Absent before host API 1.7;
       *  a panel checks for the field, since its `api.minor` counts only the methods it is offered. */
      workspaceId: pluginWorkspaceIdSchema.optional(),
      /** 所属主机上的路径，仅向显式请求的 worker 返回。 */
      path: z.string().min(1).max(PLUGIN_HOST_TEXT_MAX_LENGTH).optional(),
      branch: z.string().max(PLUGIN_WORKSPACE_LABEL_MAX_LENGTH),
      displayName: z.string().max(PLUGIN_WORKSPACE_LABEL_MAX_LENGTH),
      /** Terminals of the focused workspace, so callers can address a specific
       *  terminal id — the API has no "active terminal" write target. */
      terminals: z
        .array(
          z
            .object({
              id: z.string().min(1).max(PLUGIN_TERMINAL_ID_MAX_LENGTH),
              /** The pane's name, or its terminal title; absent when it has neither. */
              title: z.string().max(PLUGIN_WORKSPACE_LABEL_MAX_LENGTH).optional()
            })
            .strict()
        )
        .max(PLUGIN_WORKSPACE_TERMINAL_LIMIT)
    })
    .strict()
    .nullable()
)

const workspaceReadContextParams = lazyZodSchema(() =>
  z
    .strictObject({
      /** 仅 worker 可请求返回聚焦工作区在所属主机上的路径。 */
      includePath: z.boolean().optional()
    })
    .optional()
)

/** 聚焦上下文读取规则，面板和编辑器不提供路径。 */
export const workspaceReadContextSpec = spec({
  summary:
    'Id, branch, name, terminals and focused workspace path on its owner host when a worker asks with `includePath` (host API 1.11); null when none is focused. Frames and `workspace.changed` events never include `path`.',
  since: 0,
  paramsSince: { includePath: 11 },
  workerOnlyParams: ['includePath'],
  scope: 'active-workspace',
  capability: 'workspace:read',
  mutation: false,
  surfaces: ALL_SURFACES,
  params: workspaceReadContextParams,
  result: pluginWorkspaceContextSchema
})
