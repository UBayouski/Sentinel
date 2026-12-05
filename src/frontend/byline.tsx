import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, { SectionMessage, Spinner, Stack, Text, useProductContext } from "@forge/react";
import { call } from "./api";
import type { PageCheck } from "../types";
import type { PagePeople } from "../twg";
import { PeopleLine } from "./people";
import { AppliedNotice, ReviewList } from "./review-list";
import { timeAgo } from "./time";

/** Confluence byline popup: outdated sections on this page and their fixes. */
function App() {
  const context = useProductContext();
  const [checks, setChecks] = useState<PageCheck[] | null>(null);
  const [people, setPeople] = useState<PagePeople | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await call("getPageFindings");
      setError(res.error ?? null);
      setChecks(res.checks);
      setPeople(res.people);
    } catch {
      setError("Couldn't load findings. Try again in a moment.");
      setChecks([]);
    }
  }, []);

  useEffect(() => {
    if (context) void load();
  }, [context, load]);

  if (!checks) return <Spinner label="Checking this page" />;
  if (error) {
    return (
      <SectionMessage appearance="warning" title="Sentinel couldn't check this page">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  const onChanged = (didApply: boolean) => {
    if (didApply) setApplied(true);
    void load();
  };
  const siteUrl = (context as { siteUrl?: string } | undefined)?.siteUrl;

  const total = checks.reduce((n, c) => n + c.findings.length, 0);
  if (total === 0) {
    // Never checked is not the same as up to date.
    if (checks.length === 0) {
      return (
        <SectionMessage appearance="information" title="Not checked yet">
          <Text>
            Sentinel checks this page when a Jira issue that links to it, or that it mentions, changes. Nothing has
            triggered a check so far.
          </Text>
        </SectionMessage>
      );
    }
    const latest = checks.reduce((a, b) => (a.checkedAt > b.checkedAt ? a : b));
    return (
      <Stack space="space.150">
        {applied && <AppliedNotice />}
        <SectionMessage appearance="success" title="Up to date">
          <Text>
            Checked against {checks.map((c) => c.issueKey).join(", ")}, last {timeAgo(latest.checkedAt)}. No section
            contradicts those issues.
          </Text>
        </SectionMessage>
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      {applied && <AppliedNotice />}
      <PeopleLine people={people} />
      <ReviewList checks={checks} onChanged={onChanged} siteUrl={siteUrl} />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
