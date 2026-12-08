import type { StoredFinding } from "./types";

// Pure helpers for stored findings (unit-tested, no Forge imports).

interface Node {
  type: string;
  text?: string;
  marks?: unknown[];
  content?: Node[];
}

const PLAIN_TYPES = new Set(["paragraph", "bulletList", "orderedList", "listItem", "text", "hardBreak", "rule"]);

/**
 * Whether replacing these nodes with plain text would lose something: links, bold or other
 * marks, mentions, smart links, dates, tables, panels...
 */
export function hasRichContent(nodes: Node[]): boolean {
  return nodes.some(
    (n) =>
      !PLAIN_TYPES.has(n.type) ||
      (n.type === "text" && (n.marks?.length ?? 0) > 0) ||
      hasRichContent(n.content ?? []),
  );
}

export interface MergeInput {
  /** Findings stored by earlier checks of this page for this issue. */
  previous: StoredFinding[];
  /** Findings from this run. */
  fresh: StoredFinding[];
  /** Sections the model judged in this run. */
  evaluated: Set<string>;
  /** Sections whose check failed in this run. */
  failed: Set<string>;
  /** Current text hash per section id. */
  hashes: Map<string, string>;
  /** Issue fields this run was about (lower case). */
  fields: string[];
}

/**
 * A finding stays until the section is fixed or edited, or until a later change to the same
 * field is judged fine. A change to another field (say Status) says nothing about a finding
 * that came from the description, so it must not clear it.
 */
export function mergeFindings({ previous, fresh, evaluated, failed, hashes, fields }: MergeInput): StoredFinding[] {
  const freshIds = new Set(fresh.map((f) => f.sectionId));
  const kept = previous.filter((p) => {
    if (freshIds.has(p.sectionId)) return false;
    if (hashes.get(p.sectionId) !== p.textHash) return false; // section edited or removed
    if (failed.has(p.sectionId) || !evaluated.has(p.sectionId)) return true;
    // Judged again and found fine: only believe it if this run covered the finding's field.
    const sameField = !p.fields?.length || p.fields.some((f) => fields.includes(f));
    return !sameField;
  });
  return [...fresh, ...kept];
}

/** Put explicitly requested pages first, then trim to the page limit. */
export function prioritise<T extends { id: string }>(found: T[], requested: T[], limit: number): T[] {
  const requestedIds = new Set(requested.map((r) => r.id));
  const merged = [
    ...found.filter((f) => requestedIds.has(f.id)),
    ...requested.filter((r) => !found.some((f) => f.id === r.id)),
    ...found.filter((f) => !requestedIds.has(f.id)),
  ];
  return merged.slice(0, Math.max(1, limit));
}

/** Lower case, straight quotes and dashes, no list markers, single spaces: how quotes are compared with page text. */
export function normalizeQuote(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″"]/g, "'")
    .replace(/[‐-―−]/g, "-")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:!?)])/g, "$1")
    .trim()
    .toLowerCase();
}

/**
 * Whether at least one evidence quote really occurs in the section text. The model is asked to quote the
 * outdated statement verbatim; a quote it made up, or took from elsewhere, doesn't count. Ellipses split a
 * quote into parts that must each occur; surrounding quote marks and trailing punctuation are ignored.
 */
export function quotesFound(evidence: readonly string[] | undefined, sectionText: string): boolean {
  const text = normalizeQuote(sectionText);
  return (evidence ?? []).some((q) => {
    const parts = normalizeQuote(q)
      .split(/\[?(?:\.{3}|…)\]?/)
      .map((p) => p.replace(/^['\s]+/, "").replace(/^(?:[-*•]|\d+[.)])\s+/, "").replace(/['\s.,;:!?]+$/, ""))
      .filter((p) => p.length > 0);
    return parts.length > 0 && parts.join("").length >= 8 && parts.every((p) => text.includes(p));
  });
}

/**
 * Whether one-click Apply is blocked because no evidence quote was found in the section. Only "outdated"
 * findings with a suggestion are checked: "maybe outdated" ones have no suggestion to apply. Findings stored
 * before the check existed are checked here against the section text they were made from.
 */
export function quoteBlocked(f: Pick<StoredFinding, "status" | "suggestedText" | "quoteFound" | "evidence" | "currentText">): boolean {
  if (f.status !== "outdated" || !f.suggestedText) return false;
  return (f.quoteFound ?? quotesFound(f.evidence, f.currentText)) === false;
}

/** Whether a user's text is just the blocked suggestion again (ignoring case, spacing and punctuation). */
export function sameAsSuggestion(text: string, suggestion: string | undefined): boolean {
  return Boolean(suggestion) && normalizeQuote(text).replace(/[^\p{L}\p{N}]+/gu, "") === normalizeQuote(suggestion!).replace(/[^\p{L}\p{N}]+/gu, "");
}
