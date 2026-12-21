import { z } from 'zod'
import {
  PLUGIN_HOST_TEXT_MAX_LENGTH,
  pluginWorkspaceIdSchema
} from './plugin-host-api-workspace-methods'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const PLUGIN_WORKSPACE_TERMINAL_LIMIT = 50
export const PLUGIN_WORKSPACE_LABEL_MAX_LENGTH = 512
export const PLUGIN_TERMINAL_ID_MAX_LENGTH = 1024

/** What `workspace.readContext` answers and `workspace.changed` carries; `path` is returned only
 *  to a worker passing `includePath` (host API 1.18), and frames and `workspace.changed` events
 *  never carry it. */
export const pluginWorkspaceContextSchema = lazyZodSchema(() =>
  z
    .object({
      /** The id `workspace.list` gives this workspace, which every workspace method takes: its
       *  `identity:` or `folder:` id, or for a workspace with no identity its raw id, which embeds
       *  its path and so reaches workers only, never panels or editors. Absent before host API 1.7;
       *  a panel checks for the field, since its `api.minor` counts only the methods it is offered. */
      workspaceId: pluginWorkspaceIdSchema.optional(),
      /** Focused worktree/folder path on the host that owns it (local, WSL, SSH or a paired
       *  server); only returned to a worker that asks with `includePath` (host API 1.18). Frames
       *  and `workspace.changed` events never carry it. */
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
