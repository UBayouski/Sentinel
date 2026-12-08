import api, { assumeTrustedRoute, route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { nextSearchPath, type SpacePage } from "./overview";
import type { IssueIndex, PageCheck } from "./types";

// Findings live on the Confluence page as a content property, so both installations
// (Jira, where the worker runs, and Confluence, where the byline runs) can read them,
// and Confluence page permissions apply. KVS is per installation, so it only holds
// the Jira-side issue → pages index.

type Fetcher = ReturnType<typeof api.asApp> | ReturnType<typeof api.asUser>;

const PROPERTY_KEY = "sentinel-findings";
const issueIndexKey = (key: string) => `i:${key}`;

interface PropertyValue {
  checks: PageCheck[];
}
interface Property {
  id: string;
  value: PropertyValue;
  version: { number: number };
}

async function readProperty(pageId: string, as: Fetcher): Promise<Property | null> {
  const res = await as.requestConfluence(route`/wiki/api/v2/pages/${pageId}/properties?key=${PROPERTY_KEY}`);
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error(`read property ${pageId}: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { results?: Property[] };
  return body.results?.[0] ?? null;
}

async function writeProperty(pageId: string, existing: Property | null, value: PropertyValue, as: Fetcher) {
  const res = existing
    ? await as.requestConfluence(route`/wiki/api/v2/pages/${pageId}/properties/${existing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: PROPERTY_KEY, value, version: { number: existing.version.number + 1 } }),
      })
    : await as.requestConfluence(route`/wiki/api/v2/pages/${pageId}/properties`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: PROPERTY_KEY, value }),
      });
  if (!res.ok) {
    const err = new Error(`write property ${pageId}: HTTP ${res.status} ${await res.text()}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
}

/** Read-modify-write the page's checks, retrying once on a version conflict. */
async function updateChecks(pageId: string, as: Fetcher, fn: (checks: PageCheck[]) => PageCheck[]) {
  for (let attempt = 0; ; attempt++) {
    const existing = await readProperty(pageId, as);
    const checks = fn(existing?.value.checks ?? []);
    try {
      await writeProperty(pageId, existing, { checks }, as);
      return;
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (attempt === 0 && (status === 409 || status === 400)) continue;
      throw e;
    }
  }
}

/** Called by the worker (Jira installation). */
export async function savePageCheck(check: PageCheck): Promise<void> {
  await updateChecks(check.pageId, api.asApp(), (checks) => [
    ...checks.filter((c) => c.issueKey !== check.issueKey),
    check,
  ]);
  const index = (await kvs.get<IssueIndex>(issueIndexKey(check.issueKey))) ?? {
    issueKey: check.issueKey,
    pageIds: [],
    updatedAt: "",
  };
  if (!index.pageIds.includes(check.pageId)) index.pageIds.push(check.pageId);
  index.updatedAt = check.checkedAt;
  await kvs.set(issueIndexKey(check.issueKey), index);
}

/** All checks for a page. Returns [] if the caller can't read the page. */
export async function getPageChecks(pageId: string, as: Fetcher): Promise<PageCheck[]> {
  return (await readProperty(pageId, as))?.value.checks ?? [];
}

export async function getPageCheck(pageId: string, issue: string, as: Fetcher): Promise<PageCheck | undefined> {
  return (await getPageChecks(pageId, as)).find((c) => c.issueKey === issue);
}

/**
 * Checks for an issue, limited to pages the caller can read. Looks at the pages in this
 * installation's index plus any `extraPageIds` (e.g. found live, when the index lives elsewhere).
 */
export async function getIssueChecks(key: string, as: Fetcher, extraPageIds: string[] = []): Promise<PageCheck[]> {
  const index = await kvs.get<IssueIndex>(issueIndexKey(key));
  const ids = [...new Set([...(index?.pageIds ?? []), ...extraPageIds])];
  const checks = await Promise.all(ids.map((id) => getPageCheck(id, key, as).catch(() => undefined)));
  return checks.filter((c): c is PageCheck => Boolean(c));
}

/**
 * Remove one finding (after apply or dismiss). With `everyIssue`, remove the section's findings
 * from every issue's check: after a fix the section text is new, so they no longer apply.
 */
export async function removeFinding(pageId: string, issue: string, sectionId: string, as: Fetcher, everyIssue = false): Promise<void> {
  await updateChecks(pageId, as, (checks) =>
    checks.map((c) =>
      everyIssue || c.issueKey === issue ? { ...c, findings: c.findings.filter((f) => f.sectionId !== sectionId) } : c,
    ),
  );
}

const SPACE_KEY = /^[A-Za-z0-9~_-]{1,255}$/;
const SCAN_PAGE_SIZE = 50;
const SCAN_LIMIT = 500;

interface SearchContent {
  id: string;
  title: string;
  _links?: { webui?: string };
  metadata?: { properties?: Record<string, { value?: PropertyValue } | undefined> };
}

/**
 * Every page of a space the user can see, with the checks stored on it. One search returns the pages and
 * their findings property together, so a space of up to 500 pages takes at most 10 requests.
 */
export async function spacePages(spaceKey: string, as: Fetcher): Promise<{ pages: SpacePage[]; truncated: boolean }> {
  if (!SPACE_KEY.test(spaceKey)) throw new Error("Invalid space key.");
  const cql = `space = "${spaceKey}" AND type = page ORDER BY lastmodified DESC`;
  const expand = `metadata.properties.${PROPERTY_KEY}`;
  const pages: SpacePage[] = [];
  const seen = new Set<string>();
  // Search pages with a cursor: follow the "next" link Confluence returns (a short batch doesn't mean the end).
  let next: ReturnType<typeof route> | null = route`/wiki/rest/api/content/search?cql=${cql}&limit=${SCAN_PAGE_SIZE}&expand=${expand}`;
  while (next && pages.length < SCAN_LIMIT) {
    const res = await as.requestConfluence(next);
    if (!res.ok) throw new Error(`space search: HTTP ${res.status}`);
    const body = (await res.json()) as { results?: SearchContent[]; _links?: { base?: string; next?: string } };
    for (const c of body.results ?? []) {
      if (seen.has(String(c.id))) continue;
      seen.add(String(c.id));
      const value = c.metadata?.properties?.[PROPERTY_KEY]?.value;
      const url = body._links?.base && c._links?.webui ? body._links.base + c._links.webui : undefined;
      pages.push({ id: String(c.id), title: c.title, ...(url ? { url } : {}), checks: Array.isArray(value?.checks) ? value.checks : [] });
    }
    const path = nextSearchPath(body._links?.next, expand);
    next = path ? assumeTrustedRoute(path) : null;
  }
  return { pages, truncated: next !== null };
}

