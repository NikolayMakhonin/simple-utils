// fallow-ignore-file unused-export -- calcMinifiedSize.node.ts measures this file by its path, and the measurement
// counts the code that its exports keep, so no module imports them
export function getStyledText() {
  return 'text of the styled module'
}

export function loadImporter() {
  return import('./importer')
}
