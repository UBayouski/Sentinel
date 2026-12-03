// Input checks shared by the UI resolvers, the Rovo/MCP actions and the fix handlers.

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const PAGE_ID = /^\d{1,20}$/;
const SECTION_ID = /^[\w:.-]{1,200}$/;

/** Normalised issue key (trimmed, upper case), or undefined if it isn't one. */
export function issueKeyOf(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const key = v.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? key : undefined;
}

/** Numeric Confluence page id as a string, or undefined. */
export function pageIdOf(v: unknown): string | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const id = String(v).trim();
  return PAGE_ID.test(id) ? id : undefined;
}

export function sectionIdOf(v: unknown): string | undefined {
  return typeof v === "string" && SECTION_ID.test(v) ? v : undefined;
}

/** Longest replacement text a user can submit for one section. */
export const MAX_FIX_TEXT = 20_000;
