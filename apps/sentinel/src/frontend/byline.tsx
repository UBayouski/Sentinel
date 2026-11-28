import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, { SectionMessage, Spinner, Stack, Text, useProductContext } from "@forge/react";
import { call } from "./api";
import type { PageCheck } from "../types";
import type { PagePeople } from "../twg";
import { PeopleLine } from "./people";
import { ReviewList } from "./review-list";

/** Confluence byline popup: outdated sections on this page and their fixes. */
function App() {
  const context = useProductContext();
  const [checks, setChecks] = useState<PageCheck[] | null>(null);
  const [people, setPeople] = useState<PagePeople | undefined>();
  const [error, setError] = useState<string | null>(null);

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

  const total = checks.reduce((n, c) => n + c.findings.length, 0);
  if (total === 0) {
    return (
      <SectionMessage appearance="success" title="Up to date">
        <Text>No linked Jira changes have made this page outdated.</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      <PeopleLine people={people} />
      <ReviewList checks={checks} onChanged={load} />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
