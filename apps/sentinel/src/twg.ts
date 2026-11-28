import api, { __getRuntime, route } from "@forge/api";
import type { ContentRef, Resolver } from "context-diff";
import type { PageLookup } from "./confluence";

// Teamwork Graph: what the graph knows that the Jira and Confluence APIs don't easily tell us.
//   - teamworkGraphResolver: pages the graph links to the issue itself
//   - relatedIssuesResolver: pages linked to the issue's children, parent, linked and blocking
//     issues (two hops), so an epic change also reaches docs written for its stories
//   - pagePeople: who owns and works on a page, so a finding names the people who can fix it
//
// New apps can't send raw Cypher, so the queries below are registered once as persisted queries
// (scripts/register-twg-queries.js) and their keys set as Forge variables (comma-separated):
//   TWG_ISSUE_PAGES_QUERY, TWG_RELATED_PAGES_QUERY, TWG_PAGE_PEOPLE_QUERY
// A finder whose variable is missing is skipped. The graph API only works as a user, so all of
// this runs from the Rovo agent, MCP tools and the UI, never from the background worker.

const RELATED = "jira_work_item_has_child_jira_work_item|jira_work_item_links_jira_work_item|jira_work_item_blocks_jira_work_item";

/** The Cypher behind each registered query; the registration script must use the same text. */
export const TWG_CYPHER = {
  issuePages: {
    // Pages whose content links to the issue (smart links), the direction support recommends.
    pageToItem: "MATCH (p:ConfluencePage)-[:content_entity_links_entity]->(w:JiraWorkItem {ari: $issueAri}) RETURN p",
    // Pages linked from the issue's own content.
    itemToPage: "MATCH (w:JiraWorkItem {ari: $issueAri})-[:content_entity_links_entity]->(p:ConfluencePage) RETURN p",
  },
  relatedPages: {
    // The issue's children and the issues it links to or blocks, then the pages that link to those.
    outgoing: `MATCH (w:JiraWorkItem {ari: $issueAri})-[:${RELATED}]->(r:JiraWorkItem) MATCH (p:ConfluencePage)-[:content_entity_links_entity]->(r) RETURN p, r LIMIT 25`,
    // Its parent and the issues that link to or block it.
    incoming: `MATCH (r:JiraWorkItem)-[:${RELATED}]->(w:JiraWorkItem {ari: $issueAri}) MATCH (p:ConfluencePage)-[:content_entity_links_entity]->(r) RETURN p, r LIMIT 25`,
  },
  pagePeople: {
    people:
      "MATCH (p:ConfluencePage {ari: $pageAri}) OPTIONAL MATCH (o:AtlassianUser)-[:atlassian_user_owns_confluence_page]->(p) OPTIONAL MATCH (c:AtlassianUser)-[:atlassian_user_contributed_to_confluence_page]->(p) RETURN collect(DISTINCT o) AS owners, collect(DISTINCT c) AS contributors",
  },
};

const ENV = {
  issuePages: "TWG_ISSUE_PAGES_QUERY",
  relatedPages: "TWG_RELATED_PAGES_QUERY",
  pagePeople: "TWG_PAGE_PEOPLE_QUERY",
} as const;

function queryKeys(kind: keyof typeof ENV): string[] {
  // Commas or spaces: PowerShell turns an unquoted a,b into two arguments, which Forge joins with a space.
  return (process.env[ENV[kind]] ?? "").split(/[\s,]+/).filter(Boolean);
}

// Operation names must look like company_operation, or the API answers 200 with errors.
const OPERATION = "sentinel_graphQuery";
const NODE = `id data { __typename
  ... on ConfluencePage { id title webUrl }
  ... on JiraWorkItem { id key }
  ... on AtlassianUser { id accountId name } }`;
const QUERY = `query ${OPERATION}($queryKey: String!, $queryParams: CypherRequestParams) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25) {
    edges { node { columns { key value { __typename
      ... on CypherQueryResultNode { ${NODE} }
      ... on CypherQueryResultListNode { nodes { ${NODE} } }
    } } } }
  }
}`;

export type GraphPageRef = Omit<ContentRef, "via" | "rank"> & {
  /** The related issue that links to this page (related-issues finder only). */
  relatedKey?: string;
};

export const teamworkGraphResolver: Resolver<PageLookup> = {
  name: "teamwork-graph",
  priority: 2,
  async resolve({ issueKey }) {
    const keys = queryKeys("issuePages");
    if (keys.length === 0) return [];
    const issueAri = await issueAriFor(issueKey);
    const results = await Promise.all(keys.map((k) => runQuery(k, { issueAri })));
    const pages = dedupe(results.flatMap((data) => collectPages(data)));
    console.log(`[twg] ${issueKey}: ${pages.length} page(s)`);
    return pages;
  },
};

/** Pages linked to the issue's parent, children, linked and blocking issues (two hops). */
export async function findRelatedPages(issueKey: string): Promise<GraphPageRef[]> {
  const keys = queryKeys("relatedPages");
  if (keys.length === 0) return [];
  const issueAri = await issueAriFor(issueKey);
  const results = await Promise.all(keys.map((k) => runQuery(k, { issueAri })));
  const pages = dedupe(results.flatMap((data) => collectRelatedPages(data, issueKey)));
  console.log(`[twg] ${issueKey}: ${pages.length} page(s) via related issues`, pages.map((p) => `${p.id}<-${p.relatedKey}`));
  return pages;
}

/** Ranked after every direct finder: these pages are one issue away, so the LLM check decides. */
export const relatedIssuesResolver: Resolver<PageLookup> = {
  name: "teamwork-graph-related",
  priority: 3,
  resolve: ({ issueKey }) => findRelatedPages(issueKey),
};

export interface Person {
  accountId: string;
  name?: string;
}
export interface PagePeople {
  owners: Person[];
  contributors: Person[];
}

/** Owners and contributors of a page, or null if the graph query isn't set up or fails. */
export async function pagePeople(pageId: string): Promise<PagePeople | null> {
  const [key] = queryKeys("pagePeople");
  if (!key) return null;
  try {
    const data = await runQuery(key, { pageAri: `ari:cloud:confluence:${cloudId()}:page/${pageId}` });
    const people = collectPeople(data);
    console.log(`[twg] page ${pageId}: ${people.owners.length} owner(s), ${people.contributors.length} contributor(s)`);
    return people;
  } catch (e) {
    console.warn(`[twg] people for page ${pageId} failed`, String(e));
    return null;
  }
}

async function runQuery(queryKey: string, queryParams: Record<string, string>): Promise<unknown> {
  const res = await api.asUser().requestTeamworkGraph(QUERY, { queryKey, queryParams }, OPERATION);
  const body = (await res.json()) as { data?: unknown; errors?: { message: string; extensions?: { code?: string } }[] };
  // Failures often come back as HTTP 200 with errors and no data.
  if (!res.ok || body.errors?.length || !body.data) {
    const why = body.errors?.map((e) => e.extensions?.code ?? e.message).join("; ") ?? "no data";
    throw new Error(`Teamwork Graph query ${queryKey}: HTTP ${res.status} ${why}`);
  }
  return body.data;
}

function cloudId(): string {
  // contextAri looks like ari:cloud:jira::site/<cloudId> (or confluence).
  const id = /site\/([0-9a-f-]+)/i.exec(__getRuntime().contextAri ?? "")?.[1];
  if (!id) throw new Error("Teamwork Graph: no cloud id in the runtime context");
  return id;
}

async function issueAriFor(issueKey: string): Promise<string> {
  // Issue ARIs use the numeric id, not the key.
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  if (!res.ok) throw new Error(`Teamwork Graph: can't read ${issueKey} (HTTP ${res.status})`);
  const { id } = (await res.json()) as { id: string };
  return `ari:cloud:jira:${cloudId()}:issue/${id}`;
}

// --- Result parsing (pure, unit-tested) ---------------------------------------------------------

type Obj = Record<string, unknown>;

/** Every node's `data`, wherever the graph nested it. */
function dataNodes(v: unknown, out: Obj[] = []): Obj[] {
  if (!v || typeof v !== "object") return out;
  if (Array.isArray(v)) {
    v.forEach((x) => dataNodes(x, out));
    return out;
  }
  const o = v as Obj;
  if (typeof o.__typename === "string" && o.__typename !== "CypherQueryResultNode" && o.__typename !== "CypherQueryResultListNode" && "id" in o) {
    out.push(o);
  }
  Object.values(o).forEach((x) => dataNodes(x, out));
  return out;
}

function rows(data: unknown): { key: string; value: unknown }[][] {
  const edges = (data as { customQuery?: { edges?: { node?: { columns?: { key: string; value: unknown }[] } }[] } })?.customQuery?.edges ?? [];
  return edges.map((e) => e.node?.columns ?? []);
}

function pageRef(o: Obj): GraphPageRef | undefined {
  if (o.__typename !== "ConfluencePage") return undefined;
  // The graph id is an ARI (…:page/123); fall back to the page URL (/pages/123/…).
  const id = /page\/(\d+)/.exec(String(o.id ?? ""))?.[1] ?? /\/pages\/(\d+)/.exec(String(o.webUrl ?? ""))?.[1];
  if (!id) return undefined;
  const ref: GraphPageRef = { id, kind: "confluence:page" };
  if (typeof o.title === "string") ref.title = o.title;
  if (typeof o.webUrl === "string") ref.url = o.webUrl;
  return ref;
}

function dedupe<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((i) => [i.id, i])).values()];
}

/** Pull every ConfluencePage out of the result, whatever nesting the graph used. */
export function collectPages(data: unknown): GraphPageRef[] {
  return dedupe(dataNodes(data).flatMap((o) => pageRef(o) ?? []));
}

/** Rows of (page, related issue). The changed issue itself is dropped: direct finders cover it. */
export function collectRelatedPages(data: unknown, issueKey: string): GraphPageRef[] {
  return rows(data).flatMap((columns) => {
    const nodes = dataNodes(columns);
    const page = nodes.map(pageRef).find(Boolean);
    const relatedKey = nodes.find((o) => o.__typename === "JiraWorkItem" && typeof o.key === "string")?.key as string | undefined;
    if (!page || relatedKey === issueKey) return [];
    return [relatedKey ? { ...page, relatedKey } : page];
  });
}

/** Owners and contributors columns; an owner isn't repeated as a contributor. */
export function collectPeople(data: unknown): PagePeople {
  const byColumn = (name: string) => {
    const people = rows(data)
      .flatMap((columns) => columns.filter((c) => c.key === name))
      .flatMap((c) => dataNodes(c.value))
      .filter((o) => o.__typename === "AtlassianUser" && typeof o.accountId === "string")
      .map((o) => ({ accountId: o.accountId as string, ...(typeof o.name === "string" ? { name: o.name } : {}) }));
    return [...new Map(people.map((p) => [p.accountId, p])).values()];
  };
  const owners = byColumn("owners");
  const ownerIds = new Set(owners.map((o) => o.accountId));
  return { owners, contributors: byColumn("contributors").filter((c) => !ownerIds.has(c.accountId)) };
}
