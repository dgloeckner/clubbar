/**
 * The build's version, short enough to read.
 *
 * A release carries its tag (`v1.4.0`) and is left alone. An integration build
 * carries `dev-<sha>` with the full 40-character commit, which no sidebar can
 * show and nobody reads; seven characters are what git and GitHub show.
 */
export function shortBuildVersion(version: string): string {
  return version.replace(/^(dev-[0-9a-f]{7})[0-9a-f]+$/, '$1')
}
