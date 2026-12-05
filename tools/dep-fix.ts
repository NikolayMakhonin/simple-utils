// @ai ChatGPT
// TODO: use pool from @flemist/simple-utils to limit concurrent fetches
// TODO: extract to separate CLI module

import * as fs from 'fs'
import * as path from 'path'
// import { pool } from '@flemist/simple-utils'

type Options = {
  maxAgeDays: number
  updateAll: boolean
}

type PackageJson = {
  dependencies?: null | Record<string, string>
  devDependencies?: null | Record<string, string>
  peerDependencies?: null | Record<string, string>
  optionalDependencies?: null | Record<string, string>
  [key: string]: unknown
}

type NpmMeta = {
  time: Record<string, string>
}

type FixedDeps = Record<string, string>

const PKG_PATH: string = path.join(process.cwd(), 'package.json')
const WORKSPACE_PATH: string = path.join(process.cwd(), 'pnpm-workspace.yaml')
const debug = true

function log(...args: unknown[]): void {
  if (!debug) {
    return
  }
  console.log(...args)
}

function parseArgs(): Options {
  const [daysArg, flag] = process.argv.slice(2)
  const maxAgeDays = daysArg == null ? 365 : Number(daysArg)
  if (!(Number.isFinite(maxAgeDays) && maxAgeDays >= 0)) {
    throw new Error(
      `[dep-fix][parseArgs] the number of days (${daysArg}) must be a number of 0 or more`,
    )
  }
  if (flag != null && flag !== 'all') {
    throw new Error(
      `[dep-fix][parseArgs] the second argument (${flag}) can be exclusively all`,
    )
  }
  const updateAll = flag === 'all'
  if (debug) {
    log('Args parsed:', { maxAgeDays, updateAll })
  }
  return { maxAgeDays, updateAll }
}

async function readJson(filePath: string): Promise<PackageJson> {
  if (debug) {
    log('Reading JSON:', filePath)
  }
  const text = await fs.promises.readFile(filePath, 'utf8')
  const data = JSON.parse(text) as PackageJson
  if (debug) {
    log('Read JSON complete:', Object.keys(data))
  }
  return data
}

async function writeJson(filePath: string, data: PackageJson): Promise<void> {
  if (debug) {
    log('Writing JSON:', filePath)
  }
  const text = JSON.stringify(data, null, 2) + '\n'
  await fs.promises.writeFile(filePath, text)
  if (debug) {
    log('Write complete')
  }
}

async function fetchMeta(name: string): Promise<NpmMeta> {
  if (debug) {
    log('Fetching meta for', name)
  }
  const res = await fetch(`https://registry.npmjs.org/${name}`)
  if (!res.ok) {
    throw new Error(`${name}: ${res.status} ${res.statusText}`)
  }
  const meta = (await res.json()) as NpmMeta
  if (debug) {
    log('Fetched meta keys for', name, Object.keys(meta.time).length)
  }
  return meta
}

function isOlderThan(date: string, days: number): boolean {
  return new Date(date).getTime() < Date.now() - days * 86_400_000
}

function isStableVersion(version: string): boolean {
  // any version with '-' after digits is pre-release
  const hasDash = version.includes('-')
  if (debug && hasDash) {
    log('Skipping pre-release version:', version)
  }
  return !hasDash
}

function latestOlderThan(meta: NpmMeta, days: number): null | string {
  let latest: null | string = null
  const versions = Object.keys(meta.time)
  for (let i = 0, len = versions.length; i < len; i++) {
    const version = versions[i]
    if (
      version !== 'created' &&
      version !== 'modified' &&
      isStableVersion(version) &&
      isOlderThan(meta.time[version], days) &&
      (latest == null || compareVersions(version, latest) > 0)
    ) {
      latest = version
    }
  }
  return latest
}

/**
 * Compares two stable versions by their numbers, part by part,
 * because a comparison of the texts puts 1.10.0 below 1.9.0
 */
function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const partsA = a.split('.')
  const partsB = b.split('.')
  for (let i = 0; i < 3; i++) {
    const numberA = Number(partsA[i])
    const numberB = Number(partsB[i])
    if (numberA !== numberB) {
      return numberA > numberB ? 1 : -1
    }
  }
  return 0
}

async function fixDepsGroup(
  deps: Record<string, string>,
  options: Options,
  groupName: string,
  exclusions: string[],
): Promise<FixedDeps> {
  if (debug) {
    log(`Fixing ${groupName}:`, Object.keys(deps))
  }
  const fixed: FixedDeps = {}
  const keys = Object.keys(deps)

  for (let i = 0, len = keys.length; i < len; i++) {
    const name = keys[i]
    if (isExcludedFromAge(name, exclusions)) {
      log(
        `[dep-fix][fixDepsGroup] ${name} is in minimumReleaseAgeExclude` +
          ' of pnpm-workspace.yaml, so it keeps its version',
      )
      continue
    }
    const verRaw = deps[name]
    const current = verRaw.replace(/^[^\d]*/, '')
    if (debug) {
      log(`Processing ${groupName} ${name}@${current}`)
    }
    const meta = await fetchMeta(name)
    const time = meta.time
    const currentTime = time?.[current]

    const isTooNew =
      !currentTime || !isOlderThan(currentTime, options.maxAgeDays)
    const needs = options.updateAll || isTooNew
    if (!needs) {
      if (debug) {
        log('No update needed for', name)
      }
      continue
    }

    const latest = latestOlderThan(meta, options.maxAgeDays)
    if (latest) {
      fixed[name] = `${latest}`
      if (debug) {
        log('Will fix', name, '→', latest)
      }
    } else {
      log(
        `[dep-fix][fixDepsGroup] no stable version of ${name} was released` +
          ` ${options.maxAgeDays} or more days ago`,
      )
    }
  }

  if (debug) {
    log(`Finished ${groupName}. Fixed:`, fixed)
  }
  return fixed
}

async function main(): Promise<void> {
  const start = Date.now()
  if (debug) {
    log('--- dep-fix started ---', new Date(start).toISOString())
  }

  const options = parseArgs()
  const pkg = await readJson(PKG_PATH)
  const exclusions = await readAgeExclusions()

  // peerDependencies hold the ranges that the users of the package must satisfy,
  // never a version that this project installs, so the script leaves them as they are
  const allGroups: Record<string, Record<string, string>> = {
    dependencies: pkg.dependencies || {},
    devDependencies: pkg.devDependencies || {},
    optionalDependencies: pkg.optionalDependencies || {},
  }

  const totalFixed: Record<string, FixedDeps> = {}
  for (const [group, deps] of Object.entries(allGroups)) {
    if (!Object.keys(deps).length) {
      continue
    }
    totalFixed[group] = await fixDepsGroup(deps, options, group, exclusions)
  }

  let changed = false
  for (const [group, fixed] of Object.entries(totalFixed)) {
    if (Object.keys(fixed).length) {
      ;(pkg as any)[group] = { ...(pkg as any)[group], ...fixed }
      changed = true
    }
  }

  if (changed) {
    await writeJson(PKG_PATH, pkg)
    log('Dependencies fixed:', totalFixed)
  } else {
    log('No dependencies need fixing')
  }

  const end = Date.now()
  if (debug) {
    log(
      '--- dep-fix finished ---',
      new Date(end).toISOString(),
      '| Duration:',
      end - start,
      'ms',
    )
  }
}

/**
 * Reads the patterns of minimumReleaseAgeExclude of pnpm-workspace.yaml,
 * the packages that pnpm installs at their newest versions at once,
 * so that the script leaves them as they are
 */
async function readAgeExclusions(): Promise<string[]> {
  const text = await fs.promises.readFile(WORKSPACE_PATH, 'utf8')
  const lines = text.split(/\r?\n/)
  const index = lines.findIndex(o => o.startsWith('minimumReleaseAgeExclude:'))
  if (index < 0) {
    return []
  }
  if (lines[index] !== 'minimumReleaseAgeExclude:') {
    throw new Error(
      `[dep-fix][readAgeExclusions] minimumReleaseAgeExclude of ${WORKSPACE_PATH}` +
        ' must be a list with one pattern on each line',
    )
  }
  const exclusions: string[] = []
  for (let i = index + 1, len = lines.length; i < len; i++) {
    const match = /^\s+- (.+)$/.exec(lines[i])
    if (!match) {
      break
    }
    exclusions.push(match[1].trim().replace(/^'(.*)'$|^"(.*)"$/, '$1$2'))
  }
  return exclusions
}

/**
 * Whether a pattern of minimumReleaseAgeExclude matches the name of a package.
 * A pattern is a name, or a name with * for any text, such as @flemist/*
 */
function isExcludedFromAge(name: string, exclusions: string[]): boolean {
  for (let i = 0, len = exclusions.length; i < len; i++) {
    const pattern = exclusions[i]
    // pnpm also takes a name with versions, such as nx@21.6.5, which exempts
    // exclusively those versions, while this script decides for a whole package
    if (pattern.indexOf('@', 1) >= 0) {
      throw new Error(
        `[dep-fix][isExcludedFromAge] the pattern (${pattern}) of minimumReleaseAgeExclude` +
          ' names versions, which this script does not support',
      )
    }
    const regExp = new RegExp(
      '^' +
        pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') +
        '$',
    )
    if (regExp.test(name)) {
      return true
    }
  }
  return false
}

main().catch((error: unknown) => {
  console.error('[dep-fix] failed', error)
  process.exit(1)
})
