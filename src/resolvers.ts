import api from "@forge/api";
import Resolver from "@forge/resolver";
import { visibleToUser } from "./confluence";
import { applyFinding, dismissFinding, outcome, type FixRequest } from "./fixes";
import { summariseSpace } from "./overview";
import { getIssueChecks, getPageChecks, spacePages } from "./store";
import { queueCurrentStateCheck } from "./trigger";
import { findRelatedPages, pagePeople } from "./twg";
import { pageIdOf } from "./validate";

const resolver = new Resolver();

type Ctx = { extension?: { content?: { id?: string | number }; issue?: { key?: string }; space?: { key?: string } } };

/** Findings for the page the user is looking at (byline popup and page banner). */
resolver.define("getPageFindings", async ({ context }) => {
  const pageId = (context as Ctx).extension?.content?.id;
  if (!pageId) {
    console.warn("[ui] getPageFindings: no page id in context", Object.keys((context as Ctx).extension ?? {}));
    return { checks: [], error: "Couldn't tell which page this is." };
  }
  // Clean checks are returned too, so the UI can tell "checked, up to date" from "never checked".
  const checks = await getPageChecks(String(pageId), api.asUser());
  const withFindings = checks.filter((c) => c.findings.length > 0).length;
  console.log(`[ui] getPageFindings ${pageId}: ${checks.length} check(s), ${withFindings} with findings`);
  // Who can fix it, from Teamwork Graph. Only looked up when there's something to fix.
  const people = withFindings ? await pagePeople(String(pageId)) : null;
  return { checks, ...(people ? { people } : {}) };
});

/**
 * Pages linked to this issue's parent, children and linked issues (Teamwork Graph, two hops),
 * with whether this issue has checked them yet.
 */
resolver.define("getRelatedDocs", async ({ context }) => {
  const key = (context as Ctx).extension?.issue?.key;
  if (!key) return { pages: [], error: "Couldn't tell which issue this is." };
  try {
    const refs = await findRelatedPages(key);
    const checked = new Set((await getIssueChecks(key, api.asUser(), refs.map((r) => r.id))).map((c) => c.pageId));
    const pages = refs.map((r) => ({ ...r, checked: checked.has(r.id) }));
    console.log(`[ui] getRelatedDocs ${key}:`, pages.map((p) => `${p.id}<-${p.relatedKey} checked=${p.checked}`));
    return { pages };
  } catch (e) {
    console.warn(`[ui] getRelatedDocs ${key} failed`, String(e));
    return { pages: [], error: "Teamwork Graph couldn't be reached. Try again in a moment." };
  }
});

/** Check the related pages against this issue's current summary and description. */
resolver.define("checkRelatedDocs", async ({ context, payload }) => {
  const key = (context as Ctx).extension?.issue?.key;
  const pageIds = ((payload as { pageIds?: unknown }).pageIds ?? []) as unknown[];
  const requested = pageIds.flatMap((id) => pageIdOf(id) ?? []).slice(0, 8);
  const ids = (await visibleToUser(requested.map((id) => ({ id })))).map((p) => p.id);
  if (!key || ids.length === 0) return { ok: false, reason: "Nothing to check." };
  const res = await queueCurrentStateCheck(key, ids);
  console.log(`[ui] checkRelatedDocs ${key}`, ids, res);
  return res;
});

/** Check now, from the issue panel: compare linked docs with the issue's current summary and description. */
resolver.define("checkIssueDocs", async ({ context }) => {
  const key = (context as Ctx).extension?.issue?.key;
  if (!key) return { ok: false, reason: "Couldn't tell which issue this is." };
  const res = await queueCurrentStateCheck(key);
  console.log(`[ui] checkIssueDocs ${key}`, res.ok ? "queued" : `refused: ${res.reason}`);
  return res;
});

/** Pages affected by the current issue (Jira installation). Only pages the user can read come back. */
resolver.define("getIssueDocs", async ({ context }) => {
  const key = (context as Ctx).extension?.issue?.key;
  if (!key) return { checks: [], error: "Couldn't tell which issue this is." };
  const checks = await getIssueChecks(key, api.asUser());
  console.log(`[ui] getIssueDocs ${key}:`, checks.map((c) => `${c.pageId} checked ${c.checkedAt} ${c.findings.length} finding(s)`));
  return { checks };
});

resolver.define("applyFix", async ({ payload }) => {
  const res = await applyFinding(payload as unknown as FixRequest);
  console.log(`[ui] applyFix`, outcome(res));
  return res;
});

resolver.define("dismiss", async ({ payload }) => {
  const res = await dismissFinding(payload as unknown as FixRequest);
  console.log(`[ui] dismiss`, outcome(res));
  return res;
});

/** Space overview: every page in this space with open findings, read as the user. */
resolver.define("getSpaceOverview", async ({ context }) => {
  const spaceKey = (context as Ctx).extension?.space?.key;
  if (!spaceKey) return { error: "Couldn't tell which space this is." };
  try {
    const { pages, truncated } = await spacePages(String(spaceKey), api.asUser());
    const overview = summariseSpace(pages, truncated);
    console.log(`[ui] getSpaceOverview: ${overview.scanned} page(s), ${overview.rows.length} with findings`);
    return { overview };
  } catch (e) {
    console.warn("[ui] getSpaceOverview failed", String(e));
    return { error: "Couldn't read this space. Try again in a moment." };
  }
});

export const uiResolver = resolver.getDefinitions();
