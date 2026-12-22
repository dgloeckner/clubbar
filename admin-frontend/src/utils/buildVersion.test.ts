import { describe, expect, it } from 'vitest'
import { shortBuildVersion } from './buildVersion'

describe('shortBuildVersion', () => {
  it('cuts the commit of an integration build to the seven characters git shows', () => {
    expect(shortBuildVersion('dev-8bb3ea98af6c499d9321c2dbb7b3f2aa00112233')).toBe('dev-8bb3ea9')
  })

  it.each(['v1.4.0', 'v1.4.0-rc.1', 'dev', 'dev-8bb3ea9', 'dev-local'])('leaves %s alone', (version) => {
    expect(shortBuildVersion(version)).toBe(version)
  })
})
