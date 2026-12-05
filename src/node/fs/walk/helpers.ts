import * as path from 'path'
import type { FsStats } from 'src/node/fs/fsStats'

// TODO: write doc comments
export function getDrive(path: string): string {
  return path.match(/^[/\\]?[^/\\]*/)![0]
}

/**
 * The device and the inode number of an entry as one string,
 * equal exactly for the stats of one entry, whatever path reached it
 */
export function getFileId(stat: FsStats): string {
  return stat.dev + '|' + stat.ino
}

// TODO: write doc comments
export function pathResolve(_path: string): string {
  if (_path.endsWith(':')) {
    // если этого не сделать path.resolve заменит "D:" на ".", а потом на текущую папку
    _path += '/'
  }
  return path.resolve(_path)
}
