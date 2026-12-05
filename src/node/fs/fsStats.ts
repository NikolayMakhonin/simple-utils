import * as fs from 'fs'

/**
 * The stats of a file system entry, like fs.Stats, without loss of the values
 * of the file system: the inode number and the times in nanoseconds are bigints,
 * because they exceed the range in which a Number is exact,
 * and every other value is a Number, which holds it exactly
 */
export type FsStats = {
  isFile: boolean
  isDirectory: boolean
  isSymbolicLink: boolean
  isBlockDevice: boolean
  isCharacterDevice: boolean
  isFIFO: boolean
  isSocket: boolean
  /** The device that holds the entry; dev and ino together tell entries apart */
  dev: number
  /** The inode number, unique among the entries of one device */
  ino: bigint
  mode: number
  nlink: number
  uid: number
  gid: number
  rdev: number
  size: number
  blksize: number
  blocks: number
  /** Whole milliseconds since 1970, without the fraction that fs.Stats gives */
  atimeMs: number
  mtimeMs: number
  ctimeMs: number
  birthtimeMs: number
  /** Nanoseconds since 1970 */
  atimeNs: bigint
  mtimeNs: bigint
  ctimeNs: bigint
  birthtimeNs: bigint
}

export type FsStatsOptions = {
  /**
   * With true, the stats of the entry that a symbolic link points to, as fs.stat gives;
   * otherwise the stats of the link itself, as fs.lstat gives
   */
  followLinks?: null | boolean
}

/**
 * Like fs.promises.lstat, or fs.promises.stat with followLinks, but gives FsStats.
 * Throws when a value that FsStats holds as a Number lies outside the range
 * in which a Number is exact, instead of rounding it
 */
export async function fsStats(
  path: string,
  options?: null | FsStatsOptions,
): Promise<FsStats> {
  const stats = options?.followLinks
    ? await fs.promises.stat(path, { bigint: true })
    : await fs.promises.lstat(path, { bigint: true })
  return {
    isFile: stats.isFile(),
    isDirectory: stats.isDirectory(),
    isSymbolicLink: stats.isSymbolicLink(),
    isBlockDevice: stats.isBlockDevice(),
    isCharacterDevice: stats.isCharacterDevice(),
    isFIFO: stats.isFIFO(),
    isSocket: stats.isSocket(),
    dev: toNumberExact(stats.dev, 'dev', path),
    ino: stats.ino,
    mode: toNumberExact(stats.mode, 'mode', path),
    nlink: toNumberExact(stats.nlink, 'nlink', path),
    uid: toNumberExact(stats.uid, 'uid', path),
    gid: toNumberExact(stats.gid, 'gid', path),
    rdev: toNumberExact(stats.rdev, 'rdev', path),
    size: toNumberExact(stats.size, 'size', path),
    blksize: toNumberExact(stats.blksize, 'blksize', path),
    blocks: toNumberExact(stats.blocks, 'blocks', path),
    atimeMs: toNumberExact(stats.atimeMs, 'atimeMs', path),
    mtimeMs: toNumberExact(stats.mtimeMs, 'mtimeMs', path),
    ctimeMs: toNumberExact(stats.ctimeMs, 'ctimeMs', path),
    birthtimeMs: toNumberExact(stats.birthtimeMs, 'birthtimeMs', path),
    atimeNs: stats.atimeNs,
    mtimeNs: stats.mtimeNs,
    ctimeNs: stats.ctimeNs,
    birthtimeNs: stats.birthtimeNs,
  }
}

const MAX_SAFE_BIGINT = /* @__PURE__ */ BigInt(Number.MAX_SAFE_INTEGER)

function toNumberExact(value: bigint, name: string, path: string): number {
  if (value > MAX_SAFE_BIGINT || value < -MAX_SAFE_BIGINT) {
    throw new Error(
      `[fsStats] ${name} (${value}) of path (${path}) lies outside the range in which a Number is exact`,
    )
  }
  return Number(value)
}
