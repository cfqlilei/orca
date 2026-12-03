import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { cleanDistArtifacts, formatBuildSummary } from './dist-artifacts.mjs'

// 白名单夹具：mac 与 linux 全套产物，用于验证平台隔离清理
const MAC_DIRECTORIES = ['mac', 'mac-arm64']
const MAC_FILES = [
  'Orca-1.4.384-cfq.1-arm64-mac.zip',
  'Orca-1.4.384-cfq.1-arm64-mac.zip.blockmap',
  'orca-macos-arm64.dmg',
  'orca-macos-arm64.dmg.blockmap',
  'latest-mac.yml',
  'builder-debug.yml',
  'builder-effective-config.yaml'
]
const LINUX_DIRECTORIES = ['linux-unpacked', 'linux-arm64-unpacked']
const LINUX_FILES = [
  'orca-ide-1.4.384-cfq.1.x86_64.rpm',
  'orca-ide_1.4.384-cfq.1_amd64.deb',
  'orca-linux.AppImage'
]
const UNKNOWN_DIRECTORIES = ['manual-archive']
const UNKNOWN_FILES = ['notes.txt']

const tempRoots = []

function createDist({ directories = [], files = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'orca-dist-artifacts-'))
  tempRoots.push(root)
  const distDir = join(root, 'dist')
  mkdirSync(distDir)
  for (const name of directories) {
    mkdirSync(join(distDir, name))
  }
  for (const name of files) {
    writeFileSync(join(distDir, name), 'fixture')
  }
  return distDir
}

function sortedDirEntries(distDir) {
  return readdirSync(distDir).sort()
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe('cleanDistArtifacts', () => {
  it('TC-001-1 按 mac 白名单清理，linux 项与未知条目保留', () => {
    const distDir = createDist({
      directories: [...MAC_DIRECTORIES, ...LINUX_DIRECTORIES, ...UNKNOWN_DIRECTORIES],
      files: [...MAC_FILES, ...LINUX_FILES, ...UNKNOWN_FILES]
    })

    const removed = cleanDistArtifacts({ distDir, platform: 'mac' }).sort()

    expect(removed).toEqual([...MAC_DIRECTORIES, ...MAC_FILES].sort())
    expect(sortedDirEntries(distDir)).toEqual(
      [...LINUX_DIRECTORIES, ...LINUX_FILES, ...UNKNOWN_DIRECTORIES, ...UNKNOWN_FILES].sort()
    )
  })

  it('TC-001-2 distDir 不存在时返回空数组且不抛错', () => {
    const root = mkdtempSync(join(tmpdir(), 'orca-dist-artifacts-'))
    tempRoots.push(root)

    expect(cleanDistArtifacts({ distDir: join(root, 'missing'), platform: 'mac' })).toEqual([])
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'TC-001-3 删除失败时直接抛错，不吞异常',
    () => {
      const distDir = createDist({ files: ['Orca-1.4.384-cfq.1-arm64-mac.zip'] })
      chmodSync(distDir, 0o500)
      try {
        expect(() => cleanDistArtifacts({ distDir, platform: 'mac' })).toThrow(/EACCES|EPERM/)
      } finally {
        chmodSync(distDir, 0o700)
      }
    }
  )
})

describe('formatBuildSummary', () => {
  it('TC-004-1 输出包含版本号并按字典序列出产物', () => {
    const summary = formatBuildSummary({
      version: '1.4.387-cfq.1',
      artifacts: ['Orca-1.4.387-cfq.1-arm64-mac.zip', 'mac/', 'orca-macos-arm64.dmg']
    })

    expect(summary).toContain('1.4.387-cfq.1')
    const listed = summary
      .split('\n')
      .filter((line) => line.startsWith('  '))
      .map((line) => line.trim())
    expect(listed).toEqual(['Orca-1.4.387-cfq.1-arm64-mac.zip', 'mac/', 'orca-macos-arm64.dmg'])
  })

  it('TC-004-2 产物为空时输出版本号与无产物提示', () => {
    const summary = formatBuildSummary({ version: '1.4.387-cfq.1', artifacts: [] })

    expect(summary).toContain('1.4.387-cfq.1')
    expect(summary).toContain('无产物')
  })
})
