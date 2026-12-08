import api from "@forge/api";
import { patchSection, splitSections } from "context-diff";
import { getPage, updatePage } from "./confluence";
import { quoteBlocked, sameAsSuggestion } from "./findings";
import { hash } from "./hash";
import { getPageCheck, removeFinding } from "./store";
import { MAX_FIX_TEXT, issueKeyOf, pageIdOf, sectionIdOf } from "./validate";

export interface FixRequest {
  pageId: string;
  issueKey: string;
  sectionId: string;
  /** Replacement text. Defaults to the stored suggestion. */
  text?: string;
}
export type FixResult = { ok: true; page: string; section: string } | { ok: false; reason: string };

/** Payloads come from the UI, Rovo and MCP clients: accept well-formed ids only. */
function checkRequest(input: FixRequest | undefined) {
  const pageId = pageIdOf(input?.pageId);
  const issueKey = issueKeyOf(input?.issueKey);
  const sectionId = sectionIdOf(input?.sectionId);
  return pageId && issueKey && sectionId ? { pageId, issueKey, sectionId } : undefined;
}

/** For logs: the outcome without page titles or text. */
export function outcome(res: FixResult): string {
  return res.ok ? "ok" : `refused: ${res.reason}`;
}

/**
 * Apply a suggested fix as the current user. Used by the byline popup and the Rovo agent.
 * Refuses if the section changed since the check, so a stale suggestion never overwrites newer edits.
 */
export async function applyFinding(input: FixRequest): Promise<FixResult> {
  const req = checkRequest(input);
  if (!req) return { ok: false, reason: "Invalid request." };
  const { pageId, issueKey, sectionId } = req;
  const text = typeof input.text === "string" ? input.text : undefined;
  if (text && text.length > MAX_FIX_TEXT) return { ok: false, reason: "The replacement text is too long." };
  const as = api.asUser();
  const check = await getPageCheck(pageId, issueKey, as);
  const finding = check?.findings.find((f) => f.sectionId === sectionId);
  if (!check || !finding) return { ok: false, reason: "That finding no longer exists. It may have been applied or dismissed already." };

  const page = await getPage(pageId, as);
  const current = splitSections(page.doc).find((s) => s.id === sectionId);
  if (!current || hash(current.text) !== finding.textHash) {
    return { ok: false, reason: "This section was edited since the check. Re-run the check first." };
  }
  // Without a quote from the section, the suggestion may rest on something the page doesn't say: only a person's own text goes in.
  if (quoteBlocked(finding) && (!text?.trim() || sameAsSuggestion(text, finding.suggestedText))) {
    return { ok: false, reason: "The quotes behind this finding weren't found in the section, so the suggestion can't be applied. Check the section and apply your own corrected text, or dismiss it." };
  }
  const replacement = text?.trim() ? text : finding.suggestedText;
  if (!replacement) return { ok: false, reason: "There is no suggested text for this section." };

  const section = finding.heading ?? "intro";
  await updatePage(page, patchSection(page.doc, sectionId, replacement), `Sentinel: updated "${section}" after ${issueKey}`, as);
  await removeFinding(pageId, issueKey, sectionId, as, true);
  return { ok: true, page: page.title, section };
}

export async function dismissFinding(input: FixRequest): Promise<FixResult> {
  const req = checkRequest(input);
  if (!req) return { ok: false, reason: "Invalid request." };
  const { pageId, issueKey, sectionId } = req;
  const as = api.asUser();
  const finding = (await getPageCheck(pageId, issueKey, as))?.findings.find((f) => f.sectionId === sectionId);
  if (!finding) return { ok: false, reason: "That finding no longer exists." };
  await removeFinding(pageId, issueKey, sectionId, as);
  return { ok: true, page: pageId, section: finding.heading ?? "intro" };
}
