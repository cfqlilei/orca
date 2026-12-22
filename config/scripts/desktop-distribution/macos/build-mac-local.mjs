import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { cleanDistArtifacts, describeBuildOutputs, formatBuildSummary } from '../dist-artifacts.mjs'

export function createLocalBuildVersion(baseVersion, timestamp, commit) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(baseVersion)) {
    throw new Error(`Package version is not valid semver: ${baseVersion}`)
  }
  // A cfq build version already carries its own identity and serial; stamping it would make the
  // package version differ from the tag and the About window.
  if (baseVersion.includes('-cfq.')) {
    return baseVersion
  }
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    throw new Error('Local build timestamp is invalid.')
  }
  const sanitizedCommit = commit.replace(/[^0-9A-Za-z-]/g, '').slice(0, 12)
  if (!sanitizedCommit) {
    throw new Error('Git commit identity is empty.')
  }
  const suffix = `local.${timestamp}.${sanitizedCommit}`
  return baseVersion.includes('-') ? `${baseVersion}.${suffix}` : `${baseVersion}-${suffix}`
}

export function getLocalBuildIdentity() {
  const packageJson = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
  const commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  return {
    commit,
    version: createLocalBuildVersion(packageJson.version, Date.now(), commit)
  }
}

export function buildMacLocalElectronBuilderArgs({
  env = process.env,
  hostArch = process.arch,
  extraArgs = []
} = {}) {
  const args = [
    'exec',
    'electron-builder',
    '--config',
    'config/electron-builder.config.cjs',
    '--mac'
  ]
  const hasExplicitArch = extraArgs.some(
    (arg) => arg === '--x64' || arg === '--arm64' || arg === '--universal'
  )
  const configuredBunAot = env.ORCA_BUNDLED_BUN_AOT_RUNTIME?.trim()
  // Restrict to host arch unless the configured path explicitly provides both macOS slices.
  // Explicit target names (`dmg zip`) prevent electron-builder from expanding `mac.target` back to both arches.
  if (!hasExplicitArch && configuredBunAot && !configuredBunAot.includes('${arch}')) {
    const resolved = resolve(configuredBunAot)
    const hasBothMacSlices =
      existsSync(resolved) &&
      lstatSync(resolved).isDirectory() &&
      existsSync(join(resolved, 'orca-runtime-darwin-x64')) &&
      existsSync(join(resolved, 'orca-runtime-darwin-arm64'))
    if (!hasBothMacSlices && (hostArch === 'x64' || hostArch === 'arm64')) {
      args.push('dmg', 'zip', `--${hostArch}`)
    }
  }
  args.push(...extraArgs)
  return args
}

/**
 * 本地 mac 构建入口：先清空 dist 内 mac 旧产物，再调用 electron-builder，最后打印构建摘要。
 * 清理失败时直接抛错，electron-builder 不会启动。
 */
export function runLocalMacBuild({
  identity = getLocalBuildIdentity(),
  execFile = execFileSync,
  cwd = process.cwd(),
  extraArgs = [],
  env = process.env
} = {}) {
  const distDir = resolve(cwd, 'dist')
  const version = env.ORCA_LOCAL_BUILD_VERSION?.trim() || identity.version
  console.log(`[build:mac] local update version ${version}`)
  // 先清空同平台旧产物，保证 dist 只保留本次构建结果
  const removed = cleanDistArtifacts({ distDir, platform: 'mac' })
  if (removed.length > 0) {
    console.log(`[build:mac] 清理旧产物 ${removed.length} 项: ${removed.join(', ')}`)
  }
  execFile(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    buildMacLocalElectronBuilderArgs({ env, extraArgs }),
    {
      cwd,
      env: {
        ...env,
        ORCA_BUILD_COMMIT: env.ORCA_BUILD_COMMIT?.trim() || identity.commit,
        ORCA_LOCAL_BUILD_VERSION: version
      },
      stdio: 'inherit'
    }
  )
  console.log(
    formatBuildSummary({
      version,
      artifacts: describeBuildOutputs({ distDir, platform: 'mac' })
    })
  )
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  runLocalMacBuild({ extraArgs: process.argv.slice(2) })
}
