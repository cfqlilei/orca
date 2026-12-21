/** Release floor for host API 1.18 (the focused workspace path in `workspace.readContext`), for
 *  plugins that require it in `engines.orca`; provisional while the change is on a fork branch —
 *  the next release after 1.4.415. A fork build may ship it sooner, so a plugin should gate on
 *  `orca.api.minor` rather than on this string alone. Once upstream merges the change, replace it
 *  with the release that ships it. */
export const PLUGIN_HOST_API_1_18_SINCE = '1.4.416'
