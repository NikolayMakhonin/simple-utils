/** A failed request of a page, or another error of the page, for example of its scripts */
export type PageError = {
  /** The url of the failed request, or that of the page */
  url: URL
  /** The text of the error. For a request that got an answer, it is the status, such as 404 */
  error: string
}
