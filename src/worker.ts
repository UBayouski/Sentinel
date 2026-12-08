import api from "@forge/api";
import type { AsyncEvent } from "@forge/events";
import { actionable, checkClaims, prefilter, resolveLinkedContent, splitSections } from "context-diff";
import { PAGE_RESOLVERS, getPage, pagesInSpaces } from "./confluence";
import { hasRichContent, mergeFindings, prioritise, quotesFound } from "./findings";
import { hash } from "./hash";
import { forgeLlm } from "./llm";
import { buildPrompt } from "./prompt";
import { getSettings } from "./settings";
import { getPageCheck, savePageCheck } from "./store";
import type { CheckJob, PageCheck, StoredFinding } from "./types";

/** Async consumer: find linked pages, check relevant sections, store findings. */
export async function checkWorker(event: AsyncEvent<CheckJob>): Promise<void> {
  const { issueKey, parentKey, facts, pageIds = [] } = event.body;
  const settings = await getSettings();
  const lookup = { issueKey, ...(parentKey ? { parentKey } : {}), ...(settings.spaces.length ? { spaces: settings.spaces } : {}) };
  const { refs: found, errors } = await resolveLinkedContent(lookup, PAGE_RESOLVERS, {
    limit: settings.maxPages,
  });
  // Pages someone asked for by name come first, so a busy issue can't crowd them out.
  const requested = pageIds.map((id) => ({ id, kind: "confluence:page", via: ["requested"], rank: 99 }));
  const refs = prioritise(found, requested, settings.maxPages);
  console.log(`[worker] ${issueKey}: ${refs.length} candidate page(s)`, refs.map((r) => `${r.id} via ${r.via.join("+")}`));
  for (const e of errors) console.warn(`resolver ${e.resolver} failed`, e.error);

  // Linked and requested pages can live in any space: keep only those in the admin's spaces.
  let allowed: Set<string> | null = null;
  if (settings.spaces.length && refs.length) {
    try {
      allowed = await pagesInSpaces(refs.map((r) => r.id), settings.spaces);
    } catch (error) {
      console.error(`[worker] ${issueKey}: space filter lookup failed, nothing checked`, error);
      return;
    }
  }
  const fields = [...new Set(facts.map((f) => f.field.toLowerCase()))];

  for (const ref of refs) {
    try {
      if (allowed && !allowed.has(ref.id)) {
        console.log(`[worker] page ${ref.id}: space not in settings, skipped`);
        continue;
      }
      const page = await getPage(ref.id);
      const sections = splitSections(page.doc);
      const candidates = prefilter(facts, sections).map((s) => s.section);

      const { findings, failures } = candidates.length
        ? await checkClaims({ facts, sections: candidates, llm: forgeLlm, buildPrompt })
        : { findings: [], failures: [] };
      console.log(`[worker] page ${page.id}: ${sections.length} sections, ${candidates.length} sent to LLM, ${findings.length} findings`, findings.map((f) => `${f.sectionId}=${f.status}@${f.confidence}`));
      for (const f of failures) console.warn(`check failed for ${page.id} ${f.sectionIds.join(",")}`, f.error);

      // A failed check must never look like "up to date": skip the save if nothing was checked,
      // and keep earlier findings for sections whose batch failed.
      const failedIds = new Set(failures.flatMap((f) => f.sectionIds));
      if (candidates.length > 0 && failedIds.size === candidates.length) {
        console.error(`[worker] page ${page.id}: all checks failed, keeping previous findings`);
        continue;
      }
      const byId = new Map(sections.map((s) => [s.id, s]));
      const fresh: StoredFinding[] = actionable(findings, { minConfidence: settings.minConfidence, includeUncertain: settings.includeUncertain }).flatMap((f) => {
        const s = byId.get(f.sectionId);
        if (!s) return [];
        // The library only spots tables and panels; links and other inline formatting count too.
        const body = page.doc.content.slice(s.heading === null ? s.range[0] : s.range[0] + 1, s.range[1]);
        return [{ ...f, heading: s.heading, currentText: s.text, textHash: hash(s.text), complex: s.complex || hasRichContent(body), fields, quoteFound: quotesFound(f.evidence, s.text) }];
      });
      // Earlier findings stay unless this run re-judged them for the same field (or they were fixed).
      const previous = (await getPageCheck(page.id, issueKey, api.asApp()))?.findings ?? [];
      const stored = mergeFindings({
        previous,
        fresh,
        evaluated: new Set(candidates.map((c) => c.id)),
        failed: failedIds,
        hashes: new Map(sections.map((s) => [s.id, hash(s.text)])),
        fields,
      });

      const check: PageCheck = {
        pageId: page.id,
        pageTitle: page.title,
        pageVersion: page.version,
        issueKey,
        checkedAt: new Date().toISOString(),
        findings: stored,
      };
      if (page.url) check.pageUrl = page.url;
      await savePageCheck(check);
    } catch (error) {
      // One bad page shouldn't stop the others.
      console.error(`page ${ref.id} failed`, error);
    }
  }
}
