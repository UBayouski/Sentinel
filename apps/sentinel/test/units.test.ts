import { describe, expect, it, vi } from "vitest";

// The Forge runtime isn't available in tests; these modules only touch it inside functions.
vi.mock("@forge/api", () => ({ default: {}, route: () => "", __getRuntime: () => ({}) }));
vi.mock("@forge/events", () => ({ Queue: class {} }));
vi.mock("@forge/kvs", () => ({ kvs: {} }));

const { mentionsKey } = await import("../src/confluence");
const { collectPages, collectRelatedPages, collectPeople, TWG_CYPHER } = await import("../src/twg");
const { readFileSync } = await import("node:fs");
const { buildPrompt } = await import("../src/prompt");

describe("mentionsKey", () => {
  it("matches the key as a whole token", () => {
    expect(mentionsKey("Owner: Payments team. Tracks PAY-1. Last", "PAY-1")).toBe(true);
    expect(mentionsKey("<p>PAY-1</p>", "PAY-1")).toBe(true);
  });
  it("ignores longer keys, prefixes and fuzzy text", () => {
    expect(mentionsKey("see PAY-12", "PAY-1")).toBe(false);
    expect(mentionsKey("XPAY-1", "PAY-1")).toBe(false);
    expect(mentionsKey("How do I pay 1 invoice", "PAY-1")).toBe(false);
  });
});

describe("collectPages (Teamwork Graph results)", () => {
  it("finds pages at any depth, dedupes, and takes the numeric id from the ARI or URL", () => {
    const data = {
      customQuery: {
        edges: [
          { node: { columns: [{ key: "p", value: { __typename: "CypherQueryResultNode", data: { __typename: "ConfluencePage", id: "ari:cloud:confluence:abc:page/123", title: "Spec", webUrl: "https://x/wiki/spaces/S/pages/123/Spec" } } }] } },
          { node: { columns: [{ key: "p", value: { __typename: "CypherQueryResultListNode", nodes: [
            { data: { __typename: "ConfluencePage", id: "opaque", webUrl: "https://x/wiki/spaces/S/pages/456/Other" } },
            { data: { __typename: "ConfluencePage", id: "ari:cloud:confluence:abc:page/123" } },
            { data: { __typename: "JiraWorkItem", id: "ari:cloud:jira:abc:issue/9" } },
          ] } }] } },
        ],
      },
    };
    expect(collectPages(data).map((p) => p.id).sort()).toEqual(["123", "456"]);
  });
});

const node = (data: object) => ({ __typename: "CypherQueryResultNode", id: "x", data });
const list = (items: object[]) => ({ __typename: "CypherQueryResultListNode", nodes: items.map((data) => ({ id: "x", data })) });
const page = (id: string, title = `Page ${id}`) => ({ __typename: "ConfluencePage", id: `ari:cloud:confluence:c:page/${id}`, title });
const item = (key: string) => ({ __typename: "JiraWorkItem", id: `ari:cloud:jira:c:issue/${key.length}`, key });
const user = (accountId: string, name?: string) => ({ __typename: "AtlassianUser", id: `ari:cloud:identity::user/${accountId}`, accountId, ...(name ? { name } : {}) });
const result = (...rows: { key: string; value: object }[][]) => ({ customQuery: { edges: rows.map((columns) => ({ node: { columns } })) } });

describe("collectRelatedPages (two-hop Teamwork Graph results)", () => {
  it("pairs each page with the related issue it came through and skips the changed issue", () => {
    const data = result(
      [{ key: "p", value: node(page("200", "Checkout UX")) }, { key: "r", value: node(item("PAY-2")) }],
      [{ key: "p", value: node(page("300")) }, { key: "r", value: node(item("PAY-1")) }],
    );
    expect(collectRelatedPages(data, "PAY-1")).toEqual([{ id: "200", kind: "confluence:page", title: "Checkout UX", relatedKey: "PAY-2" }]);
  });
});

describe("collectPeople", () => {
  it("reads owners and contributors and doesn't repeat an owner as a contributor", () => {
    const data = result([
      { key: "owners", value: list([user("a", "Ana")]) },
      { key: "contributors", value: list([user("a", "Ana"), user("b", "Ben"), user("b", "Ben")]) },
    ]);
    expect(collectPeople(data)).toEqual({ owners: [{ accountId: "a", name: "Ana" }], contributors: [{ accountId: "b", name: "Ben" }] });
  });
  it("returns empty lists when the graph knows nobody", () => {
    expect(collectPeople(result([{ key: "owners", value: list([]) }, { key: "contributors", value: list([]) }]))).toEqual({ owners: [], contributors: [] });
  });
});

describe("registration script", () => {
  it("registers exactly the Cypher the app documents", () => {
    const script = readFileSync(new URL("../../../scripts/register-twg-queries.js", import.meta.url), "utf8")
      .replace(/\$\{RELATED\}/g, "jira_work_item_has_child_jira_work_item|jira_work_item_links_jira_work_item|jira_work_item_blocks_jira_work_item");
    for (const cypher of Object.values(TWG_CYPHER).flatMap((q) => Object.values(q))) expect(script).toContain(cypher);
  });
});

describe("buildPrompt", () => {
  const sections = [{ id: "retry", heading: "Retry", level: 2, text: "Retried 3 times.", range: [0, 2] as [number, number], complex: false }];
  it("shows a changelog fact as old → new", () => {
    const p = buildPrompt([{ source: "jira:PAY-1", field: "Description", from: "3 retries", to: "no retries" }], sections);
    expect(p).toContain('Description: "3 retries" → "no retries"');
  });
  it("shows an on-demand fact as the current value", () => {
    const p = buildPrompt([{ source: "jira:PAY-1", field: "Description", to: "no retries" }], sections);
    expect(p).toContain('Description (current value) → "no retries"');
  });
});
