import React, { useState } from "react";
import { Box, Button, Inline, Link, Lozenge, SectionMessage, Stack, Strike, Text, TextArea } from "@forge/react";
import { call } from "./api";
import { quoteBlocked, sameAsSuggestion } from "../findings";
import type { StoredFinding } from "../types";

interface Props {
  pageId: string;
  issueKey: string;
  finding: StoredFinding;
  /** Called after a change; `applied` is true when page text was changed. */
  onDone: (applied: boolean) => void;
  siteUrl?: string | undefined;
  pageTitle?: string | undefined;
  pageUrl?: string | undefined;
}

/** One outdated section: why, the evidence, current and suggested text, and Apply / Edit / Dismiss. */
export function FindingCard({ pageId, issueKey, finding, onDone, siteUrl, pageTitle, pageUrl }: Props) {
  const [editing, setEditing] = useState(false);
  const unverified = quoteBlocked(finding);
  // No suggestion (a "maybe outdated" finding) or one whose quotes weren't found: editing starts from the current text.
  const startText = unverified ? finding.currentText : (finding.suggestedText ?? finding.currentText);
  const [text, setText] = useState(startText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (fn: "applyFix" | "dismiss", extra: { text?: string } = {}) => {
    setBusy(true);
    setError(null);
    try {
      const res = await call(fn, { pageId, issueKey, sectionId: finding.sectionId, ...extra });
      setBusy(false);
      if (res.ok) onDone(fn === "applyFix");
      else setError(res.reason ?? "Something went wrong.");
    } catch {
      setBusy(false);
      setError("Something went wrong. Try again in a moment.");
    }
  };

  const evidence = (finding.evidence ?? []).filter(Boolean).slice(0, 2);
  const canApply = editing
    ? text.trim().length > 0 && !(unverified && sameAsSuggestion(text, finding.suggestedText))
    : Boolean(finding.suggestedText) && !unverified;

  return (
    <Box padding="space.150" backgroundColor="elevation.surface.raised">
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text weight="bold">{finding.heading ?? "Intro"}</Text>
          <Lozenge appearance={finding.status === "outdated" ? "moved" : "default"}>
            {finding.status === "outdated" ? "Outdated" : "Maybe outdated"}
          </Lozenge>
          <Text size="small" color="color.text.subtlest">
            from {siteUrl ? <Link href={`${siteUrl}/browse/${issueKey}`} openNewTab>{issueKey}</Link> : issueKey}
          </Text>
          {pageTitle && (
            <Text size="small" color="color.text.subtlest">
              on {pageUrl ? <Link href={pageUrl} openNewTab>{pageTitle}</Link> : pageTitle}
            </Text>
          )}
        </Inline>

        <Text>
          <Text weight="semibold">Why: </Text>
          {finding.reason}
        </Text>

        {evidence.map((quote) => (
          <Text key={quote} size="small" color="color.text.subtle">
            {truncate(quote, 200)}
          </Text>
        ))}

        <Text color="color.text.subtle">
          Now: {finding.suggestedText ? <Strike>{truncate(finding.currentText)}</Strike> : truncate(finding.currentText)}
        </Text>

        {editing ? (
          // Uncontrolled: a controlled field loses characters when typing is faster than the bridge round trip.
          <TextArea defaultValue={startText} minimumRows={5} resize="vertical" onChange={(e) => setText(e.target.value)} />
        ) : (
          finding.suggestedText && <Text color="color.text.success">Suggested: {truncate(finding.suggestedText)}</Text>
        )}

        {unverified && (
          <SectionMessage appearance="warning">
            <Text>
              The quoted text wasn't found in this section, so the suggestion can't be applied. Check the section:
              write your own correction with Edit and apply it, or dismiss the finding.
            </Text>
          </SectionMessage>
        )}
        {finding.complex && (
          <SectionMessage appearance="information">
            <Text>
              This section has links, formatting, tables or panels. Applying replaces them with plain text, so check the
              page afterwards or edit it by hand.
            </Text>
          </SectionMessage>
        )}
        {error && (
          <SectionMessage appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        <Inline space="space.100">
          {(editing || finding.suggestedText) && (
            <Button
              appearance="primary"
              isDisabled={busy || !canApply}
              onClick={() => act("applyFix", editing ? { text } : {})}
            >
              {editing ? "Apply edited" : "Apply"}
            </Button>
          )}
          {editing ? (
            <Button
              isDisabled={busy}
              onClick={() => {
                setEditing(false);
                setText(startText);
              }}
            >
              Cancel
            </Button>
          ) : (
            <Button isDisabled={busy} onClick={() => setEditing(true)}>
              {finding.suggestedText ? "Edit" : "Write a fix"}
            </Button>
          )}
          <Button appearance="subtle" isDisabled={busy} onClick={() => act("dismiss")}>
            Dismiss
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}

function truncate(s: string, n = 400) {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
