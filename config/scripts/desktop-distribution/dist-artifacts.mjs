import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

// 平台产物白名单：只清理与展示这里命中的 dist 顶层条目，未知文件一律保留
export const PLATFORM_ARTIFACT_PATTERNS = {
  mac: {
    directories: ['mac', 'mac-arm64'],
    files: [
      /^Orca-.*-mac\.zip$/,
      /^Orca-.*-mac\.zip\.blockmap$/,
      /^orca-macos-.*\.dmg$/,
      /^orca-macos-.*\.dmg\.blockmap$/,
      /^latest-mac\.yml$/,
      /^builder-debug\.yml$/,
      /^builder-effective-config\.yaml$/
    ]
  },
  linux: {
    directories: ['linux-unpacked', 'linux-arm64-unpacked'],
    files: [
      /^orca-ide-.*\.rpm$/,
      /^orca-ide_.*\.deb$/,
      /^orca-linux.*\.AppImage$/,
      /^builder-debug\.yml$/,
      /^builder-effective-config\.yaml$/
    ]
  }
}

// 取出平台白名单；不支持的平台直接抛错，不设兜底
function getPlatformPatterns(platform) {
  const patterns = PLATFORM_ARTIFACT_PATTERNS[platform]
  if (!patterns) {
    throw new Error(`Unsupported platform for dist artifacts: ${platform}`)
  }
  return patterns
}

// 顶层条目是否命中平台白名单：目录按名称精确匹配，文件按正则匹配
function matchesArtifact(entry, patterns) {
  if (entry.isDirectory()) {
    return patterns.directories.includes(entry.name)
  }
  return patterns.files.some((pattern) => pattern.test(entry.name))
}

/**
 * 删除 dist 内命中平台白名单的顶层条目，返回被删条目名数组。
 * dist 不存在时返回空数组；删除失败由 rmSync 直接抛错，不吞异常。
 */
export function cleanDistArtifacts({ distDir, platform }) {
  const patterns = getPlatformPatterns(platform)
  if (!existsSync(distDir)) {
    return []
  }
  const removed = []
  for (const entry of readdirSync(distDir, { withFileTypes: true })) {
    if (!matchesArtifact(entry, patterns)) {
      continue
    }
    rmSync(join(distDir, entry.name), { recursive: entry.isDirectory(), force: true })
    removed.push(entry.name)
  }
  return removed.sort()
}

/**
 * 生成“版本 + 产物清单”的构建摘要文本；产物为空时给出无产物提示。
 */
export function formatBuildSummary({ version, artifacts }) {
  const header = `构建版本: ${version}`
  if (artifacts.length === 0) {
    return `${header}\n产物: 无产物`
  }
  const sorted = [...artifacts].sort()
  return [header, `产物（${sorted.length} 项）:`, ...sorted.map((name) => `  ${name}`)].join('\n')
}

/**
 * 读取构建后的 dist 实际产物，返回摘要行数组。
 * 只列平台白名单命中的顶层条目；目录以 `name/` 列出，blockmap 视为噪音排除。
 */
export function describeBuildOutputs({ distDir, platform }) {
  const patterns = getPlatformPatterns(platform)
  if (!existsSync(distDir)) {
    return []
  }
  return readdirSync(distDir, { withFileTypes: true })
    .filter((entry) => matchesArtifact(entry, patterns))
    .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
    .filter((name) => !name.endsWith('.blockmap'))
    .sort()
}
