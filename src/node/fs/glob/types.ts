/**
 * Tells whether to include a path. With true, the caller should include it. With false, the caller should exclude it, a
 * folder together with everything inside it. With null, the function neither includes nor excludes the path, so the
 * caller decides.
 * The function can have rules for folders alone. So the caller should also tell by isDirectory whether the path is a
 * folder
 */
export type MatchPath = (
  path: string,
  isDirectory?: null | boolean,
) => boolean | null
