import { describe, expect, it } from "vitest";
import { nextSearchPath, summariseSpace, type SpacePage } from "../src/overview";
import type { PageCheck, StoredFinding } from "../src/types";

const finding = (sectionId: string, heading: string | null, extra: Partial<StoredFinding> = {}): StoredFinding => ({
  sectionId,
  status: "outdated",
  reason: "r",
  evidence: [],
  confidence: 0.9,
  heading,
  currentText: "t",
  textHash: "h",
  complex: false,
  ...extra,
});
const check = (issueKey: string, checkedAt: string, findings: StoredFinding[]): PageCheck => ({
  pageId: "x",
  pageTitle: "x",
  pageVersion: 1,
  issueKey,
  checkedAt,
  findings,
});

describe("summariseSpace", () => {
  const pages: SpacePage[] = [
    { id: "1", title: "Never checked", checks: [] },
    { id: "2", title: "Clean", checks: [check("PAY-1", "2026-12-01T00:00:00Z", [])] },
    {
      id: "3",
      title: "Spec",
      url: "https://x/wiki/3",
      checks: [
        check("PAY-1", "2026-12-02T00:00:00Z", [finding("retry", "Retry policy"), finding("mon", "Monitoring", { quoteFound: false, suggestedText: "s" })]),
        check("PAY-7", "2026-12-05T00:00:00Z", [finding("retry", "Retry policy")]),
      ],
    },
    { id: "4", title: "Runbook", checks: [check("OPS-2", "2026-12-06T00:00:00Z", [finding("intro", null)])] },
  ];

  it("counts never-checked and up-to-date pages, and lists the rest", () => {
    const o = summariseSpace(pages);
    expect(o.notChecked).toBe(1);
    expect(o.upToDate).toBe(1);
    expect(o.scanned).toBe(4);
    expect(o.rows.map((r) => r.pageId)).toEqual(["3", "4"]);
  });

  it("merges findings across issues: sections once, every issue, latest check, unverified count", () => {
    const spec = summariseSpace(pages).rows[0]!;
    expect(spec.findings).toBe(3);
    expect(spec.sections).toEqual(["Retry policy", "Monitoring"]);
    expect(spec.issues).toEqual(["PAY-1", "PAY-7"]);
    expect(spec.lastChecked).toBe("2026-12-05T00:00:00Z");
    expect(spec.unverified).toBe(1);
    expect(spec.url).toBe("https://x/wiki/3");
  });

  it("names a heading-less section Introduction and passes truncation through", () => {
    const o = summariseSpace(pages, true);
    expect(o.rows[1]!.sections).toEqual(["Introduction"]);
    expect(o.truncated).toBe(true);
  });
});

describe("nextSearchPath", () => {
  const expand = "metadata.properties.sentinel-findings";
  it("is null at the end", () => {
    expect(nextSearchPath(undefined, expand)).toBeNull();
    expect(nextSearchPath("", expand)).toBeNull();
  });
  it("keeps a relative cursor link under /wiki", () => {
    expect(nextSearchPath(`/rest/api/content/search?cql=x&cursor=abc&limit=50&expand=${expand}`, expand)).toBe(
      `/wiki/rest/api/content/search?cql=x&cursor=abc&limit=50&expand=${expand}`,
    );
  });
  it("accepts links that already start with /wiki or are absolute, and adds a dropped expand", () => {
    expect(nextSearchPath("/wiki/rest/api/content/search?cql=x&cursor=abc", expand)).toBe(
      "/wiki/rest/api/content/search?cql=x&cursor=abc&expand=metadata.properties.sentinel-findings",
    );
    expect(nextSearchPath("https://site.atlassian.net/wiki/rest/api/content/search?cursor=a&expand=x", expand)).toBe(
      "/wiki/rest/api/content/search?cursor=a&expand=x",
    );
  });
  it("refuses anything but the search path", () => {
    expect(nextSearchPath("/rest/api/content/123?expand=x", expand)).toBeNull();
    expect(nextSearchPath("/wiki/rest/api/user/current", expand)).toBeNull();
  });
});
