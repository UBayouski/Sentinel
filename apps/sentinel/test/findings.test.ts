import { describe, expect, it } from "vitest";
import { hasRichContent, mergeFindings, prioritise } from "../src/findings";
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
