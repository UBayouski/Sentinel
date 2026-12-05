import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, { Button, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, useProductContext } from "@forge/react";
import { call, type RelatedDoc } from "./api";
import type { PageCheck } from "../types";
import { ReviewList } from "./review-list";
import { timeAgo } from "./time";

/** Jira issue panel: which docs this issue affected, plus docs of related issues (Teamwork Graph). */
function App() {
  return (
    <Stack space="space.300">
      <AffectedDocs />
      <RelatedDocs />
    </Stack>
  );
}

/**
 * Pages linked to this issue's parent, children and linked issues, found two hops away in
 * Teamwork Graph. Sentinel doesn't check them automatically (the graph only answers as a user),
 * so offer a check against this issue.
 */
function RelatedDocs() {
  const [pages, setPages] = useState<RelatedDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await call("getRelatedDocs");
      setPages(res.pages);
      setError(res.error ?? null);
    } catch {
      setPages([]);
      setError("Couldn't load related docs.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!pages) return null;
  if (error) return <Text size="small" color="color.text.subtlest">{error}</Text>;
  if (pages.length === 0) return null;

  const unchecked = pages.filter((p) => !p.checked);
  const check = async () => {
    setBusy(true);
    const res = await call("checkRelatedDocs", { pageIds: unchecked.map((p) => p.id) });
    setStatus(res.ok ? "Check started. Results appear above in about a minute (press Refresh)." : res.reason ?? "Couldn't start the check.");
    setBusy(false);
  };

  return (
    <Stack space="space.100">
      <Heading size="xsmall">Docs of related issues</Heading>
      <Text size="small" color="color.text.subtle">
        Found with Teamwork Graph: pages linked to this issue's parent, child and linked issues. A change here may
        make them outdated too.
      </Text>
      {pages.map((p) => (
        <Inline key={p.id} space="space.100" alignBlock="center">
          {p.url ? <Link href={p.url}>{p.title ?? `Page ${p.id}`}</Link> : <Text>{p.title ?? `Page ${p.id}`}</Text>}
          {p.relatedKey && <Lozenge>{`via ${p.relatedKey}`}</Lozenge>}
          {p.checked ? <Lozenge appearance="success">Checked</Lozenge> : <Lozenge>Not checked</Lozenge>}
        </Inline>
      ))}
      {status ? (
        <Text size="small">{status}</Text>
      ) : (
        unchecked.length > 0 && (
          <Inline>
            <Button spacing="compact" isDisabled={busy} onClick={() => void check()}>
              {busy ? "Starting…" : `Check ${unchecked.length} against this issue`}
            </Button>
          </Inline>
        )
      )}
    </Stack>
  );
}

function AffectedDocs() {
  const context = useProductContext();
  const siteUrl = (context as { siteUrl?: string } | undefined)?.siteUrl;
  const [checks, setChecks] = useState<PageCheck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [checkStatus, setCheckStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await call("getIssueDocs");
      setChecks(res.checks);
      setError(res.error ?? null);
    } catch {
      setError("Couldn't load affected docs. Try again in a moment.");
      setChecks((c) => c ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!checks) return <Spinner label="Loading affected docs" />;

  // Compare the linked docs with the issue as it is now. The check runs in the background.
  const checkNow = async () => {
    setStarting(true);
    try {
      const res = await call("checkIssueDocs");
      setCheckStatus(
        res.ok
          ? { ok: true, text: "Check started. Results usually appear within a minute; this list refreshes by itself." }
          : { ok: false, text: res.reason ?? "Couldn't start the check." },
      );
      if (res.ok) {
        for (const delay of [30_000, 60_000, 90_000]) setTimeout(() => void load(), delay);
        // The check is over by then: don't leave "Check started" on screen.
        setTimeout(() => setCheckStatus(null), 90_000);
      }
    } catch {
      setCheckStatus({ ok: false, text: "Couldn't start the check. Try again in a moment." });
    }
    setStarting(false);
  };

  const refresh = (
    <Stack space="space.100">
      {checkStatus && (
        <SectionMessage appearance={checkStatus.ok ? "information" : "warning"}>
          <Text>{checkStatus.text}</Text>
        </SectionMessage>
      )}
      <Inline space="space.100">
        <Button spacing="compact" isDisabled={starting} onClick={() => void checkNow()}>
          {starting ? "Starting…" : "Check docs now"}
        </Button>
        <Button appearance="subtle" spacing="compact" isDisabled={loading} onClick={() => void load()}>
          {loading ? "Refreshing…" : "Refresh"}
        </Button>
      </Inline>
    </Stack>
  );

  if (error) {
    return (
      <Stack space="space.100">
        <SectionMessage appearance="warning">
          <Text>{error}</Text>
        </SectionMessage>
        {refresh}
      </Stack>
    );
  }

  if (checks.length === 0) {
    return (
      <Stack space="space.100">
        <SectionMessage appearance="information">
          <Text>
            No docs checked for this issue yet. When it changes, Sentinel checks Confluence pages linked to it or
            mentioning its key. You can also check them now.
          </Text>
        </SectionMessage>
        {refresh}
      </Stack>
    );
  }

  const outdated = checks.reduce((n, c) => n + c.findings.length, 0);

  return (
    <Stack space="space.150">
      <Text color="color.text.subtle">
        {outdated
          ? `${outdated} section${outdated === 1 ? "" : "s"} may be outdated across ${checks.length} page${checks.length === 1 ? "" : "s"}.`
          : checks.length === 1
            ? "The checked page is up to date."
            : `All ${checks.length} checked pages are up to date.`}
      </Text>
      {checks.map((c) => (
        <Stack key={c.pageId} space="space.025">
          <Inline space="space.100" alignBlock="center">
            {c.pageUrl ? <Link href={c.pageUrl}>{c.pageTitle}</Link> : <Text>{c.pageTitle}</Text>}
            {c.findings.length > 0 ? (
              <Lozenge appearance="moved">{c.findings.length} outdated</Lozenge>
            ) : (
              <Lozenge appearance="success">Up to date</Lozenge>
            )}
          </Inline>
          {c.findings.length > 0 && (
            <Text size="small" color="color.text.subtle">
              {c.findings.map((f) => f.heading ?? "Intro").join(" · ")}
            </Text>
          )}
          <Text size="small" color="color.text.subtlest">
            Checked {timeAgo(c.checkedAt)}
          </Text>
        </Stack>
      ))}
      {outdated > 0 && (
        <Inline>
          <Button appearance={reviewing ? "subtle" : "primary"} spacing="compact" onClick={() => setReviewing(!reviewing)}>
            {reviewing ? "Hide fixes" : "Review suggested fixes"}
          </Button>
        </Inline>
      )}
      {reviewing && outdated > 0 && (
        <ReviewList checks={checks} onChanged={() => void load()} showHeading={false} siteUrl={siteUrl} showPage />
      )}
      {refresh}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
