import { invoke } from "@forge/bridge";
import type { SpaceOverview } from "../overview";
import type { PageCheck } from "../types";
import type { GraphPageRef, PagePeople } from "../twg";

type Result = { ok: boolean; reason?: string };
export type RelatedDoc = GraphPageRef & { checked: boolean };

interface Api {
  getPageFindings: { in: void; out: { checks: PageCheck[]; people?: PagePeople; error?: string } };
  getIssueDocs: { in: void; out: { checks: PageCheck[]; error?: string } };
  getRelatedDocs: { in: void; out: { pages: RelatedDoc[]; error?: string } };
  checkIssueDocs: { in: void; out: Result };
  checkRelatedDocs: { in: { pageIds: string[] }; out: Result };
  applyFix: { in: { pageId: string; issueKey: string; sectionId: string; text?: string }; out: Result };
  dismiss: { in: { pageId: string; issueKey: string; sectionId: string }; out: Result };
  getSpaceOverview: { in: void; out: { overview?: SpaceOverview; error?: string } };
}

/** Typed wrapper around invoke. Without the metadata option, invoke resolves to the resolver's return value. */
export function call<K extends keyof Api>(fn: K, payload?: Api[K]["in"]): Promise<Api[K]["out"]> {
  return invoke(fn, payload ?? {}) as Promise<Api[K]["out"]>;
}
