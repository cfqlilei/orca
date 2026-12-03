import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { runLocalLinuxBuild } from './build-linux-local.mjs'

const VERSION = '1.4.387-cfq.1'
const STALE_RPM = 'orca-ide-1.4.384-cfq.1.x86_64.rpm'
const MAC_ZIP = 'Orca-1.4.384-cfq.1-arm64-mac.zip'

let root
let distDir
let logSpy

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-build-linux-'))
  distDir = join(root, 'dist')
  mkdirSync(distDir)
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  chmodSync(distDir, 0o700)
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

describe('runLocalLinuxBuild', () => {
  it('TC-003-1 清理 linux 旧产物先于 electron-builder，架构与附加参数透传', () => {
    writeFileSync(join(distDir, STALE_RPM), 'stale')
    writeFileSync(join(distDir, MAC_ZIP), 'keep')
    let staleRpmAtCall
    let macZipAtCall
    const execFile = vi.fn(() => {
      staleRpmAtCall = existsSync(join(distDir, STALE_RPM))
      macZipAtCall = existsSync(join(distDir, MAC_ZIP))
      // 模拟 electron-builder 产出本次构建结果
      writeFileSync(join(distDir, `orca-ide-${VERSION}.x86_64.rpm`), 'built')
    })

    runLocalLinuxBuild({
      arch: 'x64',
      extraArgs: ['--publish', 'never'],
      version: VERSION,
      execFile,
      cwd: root,
      environment: {},
      platform: 'darwin'
    })

    expect(execFile).toHaveBeenCalledTimes(1)
    expect(staleRpmAtCall).toBe(false)
    expect(macZipAtCall).toBe(true)
    expect(execFile.mock.calls[0][1]).toEqual([
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--linux',
      'AppImage',
      'deb',
      'rpm',
      '--x64',
      '--publish',
      'never'
    ])
    expect(execFile.mock.calls[0][2].cwd).toBe(root)

    const summary = logSpy.mock.calls.at(-1)[0]
    expect(summary).toContain(VERSION)
    expect(summary).toContain(`orca-ide-${VERSION}.x86_64.rpm`)
  })

  it('TC-003-2 arm64 时 env 含 ORCA_LINUX_ARM64_RELEASE=1，x64 时清除', () => {
    const execFile = vi.fn()

    runLocalLinuxBuild({
      arch: 'arm64',
      version: VERSION,
      execFile,
      cwd: root,
      environment: {},
      platform: 'darwin'
    })
    runLocalLinuxBuild({
      arch: 'x64',
      version: VERSION,
      execFile,
      cwd: root,
      environment: { ORCA_LINUX_ARM64_RELEASE: '1' },
      platform: 'darwin'
    })

    expect(execFile.mock.calls[0][2].env.ORCA_LINUX_ARM64_RELEASE).toBe('1')
    expect(execFile.mock.calls[1][2].env).not.toHaveProperty('ORCA_LINUX_ARM64_RELEASE')
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'TC-003-3 清理抛错时 electron-builder 不被调用',
    () => {
      writeFileSync(join(distDir, STALE_RPM), 'stale')
      chmodSync(distDir, 0o500)
      try {
        const execFile = vi.fn()
        expect(() =>
          runLocalLinuxBuild({
            arch: 'x64',
            version: VERSION,
            execFile,
            cwd: root,
            environment: {},
            platform: 'darwin'
          })
        ).toThrow(/EACCES|EPERM/)
        expect(execFile).not.toHaveBeenCalled()
      } finally {
        chmodSync(distDir, 0o700)
      }
    }
  )
})
