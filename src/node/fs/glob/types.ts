/**
 * Tells whether to include a path. With true, the caller should include it, and with false, exclude it. With null, no
 * rule of the function concerns the path, so the caller decides.
 * A rule can concern only folders. It applies only if isDirectory is true
 */
export type MatchPath = (
  path: string,
  isDirectory?: null | boolean,
) => boolean | null
