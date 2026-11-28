/**
 * Replaces each run of slashes and backslashes with one forward slash.
 * A UNC path `\\server\share` becomes `/server/share`, another path for the file system
 */
export function pathNormalize(filePath: string): string {
  return filePath.replace(/[\\/]+/g, '/')
}
