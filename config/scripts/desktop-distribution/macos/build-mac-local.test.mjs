import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createLocalBuildVersion, runLocalMacBuild } from './build-mac-local.mjs'

const TIMESTAMP = 1764587530000
const COMMIT = '15aa870b8e42'

describe('createLocalBuildVersion', () => {
  it('stamps an ordinary base version with the local build suffix', () => {
    expect(createLocalBuildVersion('1.4.284', TIMESTAMP, COMMIT)).toBe(
      '1.4.284-local.1764587530000.15aa870b8e42'
    )
  })

  it('keeps a cfq build version as written so the tag and About show one version', () => {
    expect(createLocalBuildVersion('1.4.384-cfq.1', TIMESTAMP, COMMIT)).toBe('1.4.384-cfq.1')
  })

  it('still stamps other prerelease versions', () => {
    expect(createLocalBuildVersion('1.4.284-rc.1', TIMESTAMP, COMMIT)).toBe(
      '1.4.284-rc.1.local.1764587530000.15aa870b8e42'
    )
  })

  it('rejects a version that is not semver', () => {
    expect(() => createLocalBuildVersion('1.4', TIMESTAMP, COMMIT)).toThrow(
      'Package version is not valid semver: 1.4'
    )
  })
})

describe('runLocalMacBuild', () => {
  const IDENTITY = { commit: '15aa870b8e42', version: '1.4.387-cfq.1' }
  const STALE_MAC_ZIP = 'Orca-1.4.384-cfq.1-arm64-mac.zip'
  const LINUX_RPM = 'orca-ide-1.4.384-cfq.1.x86_64.rpm'

  let root
  let distDir
  let logSpy

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'orca-build-mac-'))
    distDir = join(root, 'dist')
    mkdirSync(distDir)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    chmodSync(distDir, 0o700)
    vi.restoreAllMocks()
    rmSync(root, { recursive: true, force: true })
  })

  it('TC-002-1 清理 mac 旧产物先于 electron-builder，linux 产物保留', () => {
    writeFileSync(join(distDir, STALE_MAC_ZIP), 'stale')
    writeFileSync(join(distDir, LINUX_RPM), 'keep')
    let staleMacZipAtCall
    let linuxRpmAtCall
    const execFile = vi.fn(() => {
      staleMacZipAtCall = existsSync(join(distDir, STALE_MAC_ZIP))
      linuxRpmAtCall = existsSync(join(distDir, LINUX_RPM))
      // 模拟 electron-builder 产出本次构建结果
      writeFileSync(join(distDir, 'Orca-1.4.387-cfq.1-arm64-mac.zip'), 'built')
      writeFileSync(join(distDir, 'Orca-1.4.387-cfq.1-arm64-mac.zip.blockmap'), 'built')
      mkdirSync(join(distDir, 'mac-arm64'))
    })

    runLocalMacBuild({ identity: IDENTITY, execFile, cwd: root })

    expect(execFile).toHaveBeenCalledTimes(1)
    expect(staleMacZipAtCall).toBe(false)
    expect(linuxRpmAtCall).toBe(true)
    expect(execFile.mock.calls[0][0]).toBe(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm')
    expect(execFile.mock.calls[0][1]).toEqual([
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac'
    ])
    expect(execFile.mock.calls[0][2].cwd).toBe(root)

    const summary = logSpy.mock.calls.at(-1)[0]
    expect(summary).toContain(IDENTITY.version)
    expect(summary).toContain('Orca-1.4.387-cfq.1-arm64-mac.zip')
    expect(summary).toContain('mac-arm64/')
    // blockmap 噪音不进入摘要
    expect(summary).not.toContain('.blockmap')
  })

  it('TC-002-2 构建身份写入 electron-builder 环境变量', () => {
    const execFile = vi.fn()

    runLocalMacBuild({ identity: IDENTITY, execFile, cwd: root })

    const env = execFile.mock.calls[0][2].env
    expect(env.ORCA_BUILD_COMMIT).toBe(IDENTITY.commit)
    expect(env.ORCA_LOCAL_BUILD_VERSION).toBe(IDENTITY.version)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'TC-002-3 清理抛错时 electron-builder 不被调用',
    () => {
      writeFileSync(join(distDir, STALE_MAC_ZIP), 'stale')
      chmodSync(distDir, 0o500)
      try {
        const execFile = vi.fn()
        expect(() => runLocalMacBuild({ identity: IDENTITY, execFile, cwd: root })).toThrow(
          /EACCES|EPERM/
        )
        expect(execFile).not.toHaveBeenCalled()
      } finally {
        chmodSync(distDir, 0o700)
      }
    }
  )
})
