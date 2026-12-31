import { formatDate, type FormatDateOptions } from './formatDate'

export type FormatDateFileNameOptions = Pick<FormatDateOptions, 'timeZone'>

/**
 * Like formatDate, but gives `YYYY-MM-DD_HH-mm-ss`, which every operating system allows in the name of a file. Returns
 * 'Invalid Date' for an invalid date. Throws for a negative year
 */
export function formatDateFileName(
  date: Date,
  options?: null | FormatDateFileNameOptions,
): string {
  return formatDate(date, {
    timeZone: options?.timeZone,
    dateTimeSeparator: '_',
    timeSeparator: '-',
  })
}
