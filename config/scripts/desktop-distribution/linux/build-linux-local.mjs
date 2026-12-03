#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { cleanDistArtifacts, describeBuildOutputs, formatBuildSummary } from '../dist-artifacts.mjs'

const SUPPORTED_ARCHES = new Set(['x64', 'arm64'])

/** Select the local Linux package architecture without relying on builder defaults. */
export function resolveLinuxBuildArch({
  platform = process.platform,
  hostArch = process.arch,
  requestedArch = process.env.ORCA_LINUX_BUILD_ARCH
} = {}) {
  const arch = requestedArch ?? (platform === 'linux' ? hostArch : 'x64')
  if (!SUPPORTED_ARCHES.has(arch)) {
    throw new Error(
      `Unsupported Linux build architecture: ${arch}. Use ORCA_LINUX_BUILD_ARCH=x64|arm64.`
    )
  }
  return arch
}

export function buildLinuxElectronBuilderArgs(arch, extraArgs = []) {
  if (!SUPPORTED_ARCHES.has(arch)) {
    throw new Error(`Unsupported Linux build architecture: ${arch}`)
  }
  return [
    'exec',
    'electron-builder',
    '--config',
    'config/electron-builder.config.cjs',
    '--linux',
    'AppImage',
    'deb',
    'rpm',
    `--${arch}`,
    ...extraArgs
  ]
}

/**
 * 本地 linux 构建入口：先清空 dist 内 linux 旧产物，再调用 electron-builder，最后打印构建摘要。
 * version 可注入用于测试；未注入时读取 cwd 下 package.json 的版本。
 * 清理失败时直接抛错，electron-builder 不会启动。
 */
export function runLocalLinuxBuild({
  arch = resolveLinuxBuildArch(),
  extraArgs = [],
  environment = process.env,
  execFile = execFileSync,
  platform = process.platform,
  cwd = resolve(import.meta.dirname, '../../../..'),
  version
} = {}) {
  const env = { ...environment }
  if (arch === 'arm64') {
    env.ORCA_LINUX_ARM64_RELEASE = '1'
  } else {
    delete env.ORCA_LINUX_ARM64_RELEASE
  }
  const distDir = resolve(cwd, 'dist')
  // 先清空同平台旧产物，保证 dist 只保留本次构建结果
  const removed = cleanDistArtifacts({ distDir, platform: 'linux' })
  if (removed.length > 0) {
    console.log(`[build:linux] 清理旧产物 ${removed.length} 项: ${removed.join(', ')}`)
  }
  const pnpm = platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  execFile(pnpm, buildLinuxElectronBuilderArgs(arch, extraArgs), {
    cwd,
    env,
    stdio: 'inherit'
  })
  const buildVersion =
    version ?? JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8')).version
  console.log(
    formatBuildSummary({
      version: buildVersion,
      artifacts: describeBuildOutputs({ distDir, platform: 'linux' })
    })
  )
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  runLocalLinuxBuild({ extraArgs: process.argv.slice(2) })
}
