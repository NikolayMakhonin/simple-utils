import * as path from 'path'
import type { FsStats } from 'src/node/fs/fsStats'

// TODO: write doc comments
export function getDrive(path: string): string {
  return /^[/\\]?[^/\\]*/.exec(path)![0]
}

/**
 * The numbers dev and ino of the stats as one text. It is the same for all paths that lead to one file or folder, also
 * for the hard links of a file.
 * Files of two drives can have the same text in newer versions of Windows, such as Windows 11 24H2, because Node.js 22.12
 * to 22.16, 23.1 to 23.11, 24.0, and 24.1 give 0 as dev of every NTFS drive there
 */
export function getFileId({ dev, ino }: FsStats): string {
  return `${dev}|${ino}`
}

/**
 * Like path.resolve with one path, but in Windows, a drive without a slash, such as `D:`, gives the root folder of this
 * drive. path.resolve gives the current folder of the drive for it
 */
export function pathResolve(itemPath: string): string {
  return path.resolve(itemPath.endsWith(':') ? `${itemPath}/` : itemPath)
}

/** A handleError that handles only an ENOENT error, which tells that a file or folder does not exist */
export function walkPathHandleErrorDefault(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'
}
