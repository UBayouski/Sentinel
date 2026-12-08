import { quoteBlocked } from "./findings";
import type { PageCheck } from "./types";

// Pure helpers for the space overview (unit-tested, no Forge imports).

/** One page in a space, with the checks stored on it (empty when Sentinel never checked it). */
export interface SpacePage {
  id: string;
  title: string;
  url?: string;
  checks: PageCheck[];
}

export interface OverviewRow {
  pageId: string;
  title: string;
  url?: string;
  /** Outdated sections, each once even if several issues flagged it. */
  sections: string[];
  findings: number;
  issues: string[];
  /** Findings whose evidence quote wasn't found in the section. */
  unverified: number;
  lastChecked: string;
}

export interface SpaceOverview {
  rows: OverviewRow[];
  /** Pages Sentinel checked that have no open findings (fixed, dismissed or never outdated). */
  upToDate: number;
  /** Pages Sentinel never checked (no Jira issue led to them yet). */
  notChecked: number;
  /** Pages read; equals the space size unless the space is larger than the scan limit. */
  scanned: number;
  truncated: boolean;
}

export function summariseSpace(pages: SpacePage[], truncated = false): SpaceOverview {
  const rows: OverviewRow[] = [];
  let upToDate = 0;
  let notChecked = 0;
  for (const p of pages) {
    if (p.checks.length === 0) {
      notChecked++;
      continue;
    }
    const findings = p.checks.flatMap((c) => c.findings.map((f) => ({ ...f, issueKey: c.issueKey })));
    if (findings.length === 0) {
      upToDate++;
      continue;
    }
    rows.push({
      pageId: p.id,
      title: p.title,
      ...(p.url ? { url: p.url } : {}),
      sections: [...new Set(findings.map((f) => f.heading || "Introduction"))],
      findings: findings.length,
      issues: [...new Set(findings.map((f) => f.issueKey))],
      unverified: findings.filter((f) => quoteBlocked(f)).length,
      lastChecked: p.checks.map((c) => c.checkedAt).sort().at(-1) ?? "",
    });
  }
  rows.sort((a, b) => b.findings - a.findings || b.lastChecked.localeCompare(a.lastChecked));
  return { rows, upToDate, notChecked, scanned: pages.length, truncated };
}

/**
 * The "next" link of a v1 content search as a path under /wiki, or null at the end. Only the search path is
 * accepted (the link comes from Confluence, but is checked anyway), and the expand is added back if the link
 * dropped it.
 */
export function nextSearchPath(link: string | undefined, expand: string): string | null {
  if (!link) return null;
  const path = link.replace(/^https?:\/\/[^/]+/, "").replace(/^\/wiki(?=\/)/, "");
  if (!path.startsWith("/rest/api/content/search?")) return null;
  return `/wiki${/[?&]expand=/.test(path) ? path : `${path}&expand=${encodeURIComponent(expand)}`}`;
}
