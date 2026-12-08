import { describe, expect, it } from "vitest";
import { hasRichContent, mergeFindings, prioritise, quoteBlocked, quotesFound, sameAsSuggestion } from "../src/findings";
import type { StoredFinding } from "../src/types";

const finding = (sectionId: string, extra: Partial<StoredFinding> = {}): StoredFinding => ({
  sectionId,
  status: "outdated",
  reason: "r",
  evidence: [],
  confidence: 0.9,
  heading: sectionId,
  currentText: "text",
  textHash: `h-${sectionId}`,
  complex: false,
  fields: ["description"],
  ...extra,
});
const hashes = (...ids: string[]) => new Map(ids.map((id) => [id, `h-${id}`]));

describe("mergeFindings", () => {
  it("keeps earlier findings when a later change didn't look at their section", () => {
    const merged = mergeFindings({
      previous: [finding("retry"), finding("monitoring")],
      fresh: [],
      evaluated: new Set(["intro"]),
      failed: new Set(),
      hashes: hashes("retry", "monitoring", "intro"),
      fields: ["status"],
    });
    expect(merged.map((f) => f.sectionId)).toEqual(["retry", "monitoring"]);
  });

  it("keeps a finding when its section is judged fine for a different field", () => {
    const merged = mergeFindings({
      previous: [finding("retry")],
      fresh: [],
      evaluated: new Set(["retry"]),
      failed: new Set(),
      hashes: hashes("retry"),
      fields: ["status"],
    });
    expect(merged).toHaveLength(1);
  });

  it("clears a finding when the same field changes again and the section is now fine", () => {
    const merged = mergeFindings({
      previous: [finding("retry")],
      fresh: [],
      evaluated: new Set(["retry"]),
      failed: new Set(),
      hashes: hashes("retry"),
      fields: ["description"],
    });
    expect(merged).toEqual([]);
  });

  it("replaces a finding with the fresh one for the same section", () => {
    const fresh = finding("retry", { reason: "new" });
    const merged = mergeFindings({
      previous: [finding("retry")],
      fresh: [fresh],
      evaluated: new Set(["retry"]),
      failed: new Set(),
      hashes: hashes("retry"),
      fields: ["description"],
    });
    expect(merged).toEqual([fresh]);
  });

  it("drops findings whose section was edited or removed, and keeps failed ones", () => {
    const merged = mergeFindings({
      previous: [finding("edited"), finding("gone"), finding("failed")],
      fresh: [],
      evaluated: new Set(["failed"]),
      failed: new Set(["failed"]),
      hashes: new Map([["edited", "other"], ["failed", "h-failed"]]),
      fields: ["description"],
    });
    expect(merged.map((f) => f.sectionId)).toEqual(["failed"]);
  });

  it("treats findings stored before fields were recorded as clearable", () => {
    const { fields: _fields, ...legacy } = finding("retry");
    const merged = mergeFindings({
      previous: [legacy],
      fresh: [],
      evaluated: new Set(["retry"]),
      failed: new Set(),
      hashes: hashes("retry"),
      fields: ["status"],
    });
    expect(merged).toEqual([]);
  });
});

describe("hasRichContent", () => {
  const p = (...content: object[]) => ({ type: "paragraph", content }) as never;
  it("accepts plain paragraphs and lists", () => {
    expect(hasRichContent([p({ type: "text", text: "plain" }), { type: "bulletList", content: [{ type: "listItem", content: [p({ type: "text", text: "x" })] }] }])).toBe(false);
  });
  it("flags links, bold, mentions, smart links and tables", () => {
    expect(hasRichContent([p({ type: "text", text: "docs", marks: [{ type: "link" }] })])).toBe(true);
    expect(hasRichContent([p({ type: "text", text: "b", marks: [{ type: "strong" }] })])).toBe(true);
    expect(hasRichContent([p({ type: "mention" })])).toBe(true);
    expect(hasRichContent([p({ type: "inlineCard" })])).toBe(true);
    expect(hasRichContent([{ type: "table" }])).toBe(true);
  });
});

describe("prioritise", () => {
  const ref = (id: string) => ({ id });
  it("puts requested pages first and respects the limit", () => {
    expect(prioritise([ref("1"), ref("2"), ref("3")], [ref("9")], 3).map((r) => r.id)).toEqual(["9", "1", "2"]);
  });
  it("doesn't duplicate a requested page that was also found", () => {
    expect(prioritise([ref("1"), ref("2")], [ref("2")], 8).map((r) => r.id)).toEqual(["2", "1"]);
  });
});

describe("quotesFound", () => {
  const section = "Failed card payments are retried automatically 3 times with exponential backoff.\nFirst retry after 1 minute\nThe customer is not notified until all retries have failed.";

  it("finds a quote copied from the section", () => {
    expect(quotesFound(["Failed card payments are retried automatically 3 times"], section)).toBe(true);
  });
  it("ignores case, smart quotes, list markers, line breaks and surrounding punctuation", () => {
    expect(quotesFound(["“- first retry after 1 minute.”"], section)).toBe(true);
    expect(quotesFound(["with exponential backoff. First retry after 1 minute"], section)).toBe(true);
  });
  it("accepts a quote shortened with an ellipsis when every part is in the section", () => {
    expect(quotesFound(["Failed card payments are retried… 3 times"], section)).toBe(true);
    expect(quotesFound(["Failed card payments are retried ... 5 times"], section)).toBe(false);
  });
  it("is false when no quote occurs in the section", () => {
    expect(quotesFound(["Payments are retried 5 times"], section)).toBe(false);
    expect(quotesFound(["NEW: no automatic retries"], section)).toBe(false);
    expect(quotesFound([], section)).toBe(false);
    expect(quotesFound(undefined, section)).toBe(false);
  });
  it("needs one matching quote, not all of them (the other may quote the change)", () => {
    expect(quotesFound(["failed card payments are NOT retried automatically", "retried automatically 3 times"], section)).toBe(true);
  });
  it("doesn't count very short fragments", () => {
    expect(quotesFound(["3 times"], section)).toBe(false);
  });
});

describe("quoteBlocked and sameAsSuggestion", () => {
  const base = { status: "outdated" as const, suggestedText: "New text.", currentText: "Payments are retried 3 times with backoff.", evidence: ["Payments are retried 3 times"] };
  it("blocks only outdated findings with a suggestion whose quotes weren't found", () => {
    expect(quoteBlocked({ ...base, quoteFound: false })).toBe(true);
    expect(quoteBlocked({ ...base, quoteFound: true })).toBe(false);
    expect(quoteBlocked({ ...base, status: "uncertain", quoteFound: false })).toBe(false);
    expect(quoteBlocked({ ...base, suggestedText: undefined, quoteFound: false })).toBe(false);
  });
  it("checks findings stored before the quote check existed", () => {
    expect(quoteBlocked({ ...base })).toBe(false);
    expect(quoteBlocked({ ...base, evidence: ["Payments are retried 5 times"] })).toBe(true);
  });
  it("treats the suggestion re-sent as edited text as the same text", () => {
    expect(sameAsSuggestion("  new TEXT ", "New text.")).toBe(true);
    expect(sameAsSuggestion("New text, checked by QA.", "New text.")).toBe(false);
    expect(sameAsSuggestion("anything", undefined)).toBe(false);
  });
  it("matches quotes across double/single quote marks, a space before punctuation and [...] ellipses", () => {
    expect(quotesFound(['the "retry" window , then'], "The 'retry' window, then stop.")).toBe(true);
    expect(quotesFound(["Payments are retried [...] with backoff"], base.currentText)).toBe(true);
  });
});
