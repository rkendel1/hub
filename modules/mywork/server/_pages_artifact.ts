/**
 * The page reader in an AppBoundry artifact (package.json "imports" #pages, condition "appboundry").
 *
 * Reading the open web means reaching any host. An AppBoundry deployment reaches only the destinations its operator
 * grants (network@1), one origin each, and none of them is "a page someone named". So no page is fetched here: every
 * read is "not-allowed" with that reason, which is what research and web.read already report and act on (a page that
 * was not read is never treated as saying anything). On a FeltKit server, _pages.ts reads public pages itself.
 */
import { pageReaderOf, type PageRead } from "./_pagetext.js";

export * from "./_pagetext.js";

export async function readPage(url: string): Promise<PageRead> {
  return {
    url,
    finalUrl: url,
    status: "not-allowed",
    httpStatus: null,
    title: "",
    text: "",
    detail: "this deployment reads no web pages: on AppBoundry an application reaches only the destinations its operator grants",
    ms: 0,
  };
}

export const pageReader = pageReaderOf(readPage);
