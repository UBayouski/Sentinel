import React, { useState } from "react";
import { Button, Heading, Inline, SectionMessage, Stack, Text } from "@forge/react";
import { router } from "@forge/bridge";
import { call } from "./api";
import type { PageCheck } from "../types";
import { FindingCard } from "./finding-card";
import { quoteBlocked } from "../findings";

interface Props {
  checks: PageCheck[];
  /** Called after any change; `applied` is true when page text was changed. */
  onChanged: (applied: boolean) => void;
  /** Hide the heading when the container already shows one (banner). */
  showHeading?: boolean;
  /** Site base URL, to link issue keys to Jira. */
  siteUrl?: string | undefined;
  /** Show which page each finding is on (Jira issue panel, where findings span pages). */
  showPage?: boolean;
  /** Show one finding at a time. The page banner can't scroll, so a long list would be cut off. */
  paged?: boolean;
}

/** Findings with per-section actions and "Apply all". Used by the byline popup, the banner and the Jira issue panel. */
export function ReviewList({ checks, onChanged, showHeading = true, siteUrl, showPage = false, paged = false }: Props) {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ applied: number; failed: string[]; skipped: number } | null>(null);
  const [index, setIndex] = useState(0);

  const items = checks.flatMap((c) => c.findings.map((f) => ({ check: c, finding: f })));
  // "Apply all" only covers plain sections with a suggestion; links, tables or panels need a look first.
  const safe = items.filter(({ finding }) => finding.suggestedText && !finding.complex && !quoteBlocked(finding));

  // The list shrinks as fixes are applied or dismissed: stay inside it.
  const at = Math.min(index, Math.max(items.length - 1, 0));
  const shown = paged ? items.slice(at, at + 1) : items;

  const applyAll = async () => {
    setBusy(true);
    const failed: string[] = [];
    let applied = 0;
    // One at a time: each apply writes a new page version.
    for (const { check, finding } of safe) {
      const res = await call("applyFix", { pageId: check.pageId, issueKey: check.issueKey, sectionId: finding.sectionId });
      if (res.ok) applied++;
      else failed.push(`${finding.heading ?? "Intro"}: ${res.reason ?? "failed"}`);
    }
    setSummary({ applied, failed, skipped: items.length - safe.length });
    setBusy(false);
    onChanged(applied > 0);
  };

  return (
    <Stack space="space.200">
      {showHeading && items.length > 0 && (
        <Heading size="small">
          {items.length} section{items.length === 1 ? "" : "s"} may be outdated
        </Heading>
      )}

      {summary && (
        <SectionMessage appearance={summary.failed.length ? "warning" : "success"}>
          <Stack space="space.050">
            <Text>
              Applied {summary.applied} fix{summary.applied === 1 ? "" : "es"}.
              {summary.skipped > 0 ? ` ${summary.skipped} left for you to review (no suggestion, or formatting that a fix would replace).` : ""}
            </Text>
            {summary.failed.map((f) => (
              <Text key={f}>{f}</Text>
            ))}
          </Stack>
        </SectionMessage>
      )}

      {safe.length > 1 && (
        <Inline>
          <Button appearance="primary" isDisabled={busy} onClick={applyAll}>
            {busy ? "Applying…" : `Apply all ${safe.length} suggestions`}
          </Button>
        </Inline>
      )}

      {shown.map(({ check, finding }) => (
        <FindingCard
          key={`${check.pageId}:${check.issueKey}:${finding.sectionId}`}
          pageId={check.pageId}
          issueKey={check.issueKey}
          finding={finding}
          siteUrl={siteUrl}
          pageTitle={showPage ? check.pageTitle : undefined}
          pageUrl={showPage ? check.pageUrl : undefined}
          onDone={onChanged}
        />
      ))}

      {paged && items.length > 1 && (
        <Inline space="space.100" alignBlock="center">
          <Button spacing="compact" isDisabled={at === 0} onClick={() => setIndex(at - 1)}>
            Previous
          </Button>
          <Button spacing="compact" isDisabled={at >= items.length - 1} onClick={() => setIndex(at + 1)}>
            Next
          </Button>
          <Text size="small" color="color.text.subtle">
            {at + 1} of {items.length}
          </Text>
        </Inline>
      )}
    </Stack>
  );
}

/**
 * Shown on the Confluence page after a fix: the page body on screen is still the old version
 * until the page reloads.
 */
export function AppliedNotice() {
  return (
    <SectionMessage appearance="success" title="Fix applied">
      <Stack space="space.100">
        <Text>A new page version was saved under your name. Reload to see the updated text.</Text>
        <Inline>
          <Button spacing="compact" onClick={() => void router.reload()}>
            Reload page
          </Button>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}
