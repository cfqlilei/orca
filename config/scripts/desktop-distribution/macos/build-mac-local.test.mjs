import { describe, expect, it } from 'vitest'

import { createLocalBuildVersion } from './build-mac-local.mjs'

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
