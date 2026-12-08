import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from "@forge/react";
import { call } from "./api";
import type { SpaceOverview } from "../overview";
import { timeAgo } from "./time";

const head = {
  cells: [
    { key: "page", content: "Page", isSortable: true },
    { key: "sections", content: "Outdated sections" },
    { key: "issues", content: "Caused by" },
    { key: "checked", content: "Last checked", isSortable: true },
  ],
};

/** Confluence space page: every page in this space that Jira changes made outdated. */
function App() {
  const context = useProductContext();
  const [overview, setOverview] = useState<SpaceOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await call("getSpaceOverview");
      setError(res.error ?? null);
      // A failed refresh keeps the rows already shown.
      if (res.overview) setOverview(res.overview);
    } catch {
      setError("Couldn't load the overview. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (context) void load();
  }, [context, load]);

  if (loading && !overview) return <Spinner label="Reading this space" />;

  const rows = (overview?.rows ?? []).map((r) => ({
    key: r.pageId,
    cells: [
      {
        key: r.title,
        content: r.url ? <Link href={r.url}>{r.title}</Link> : <Text>{r.title}</Text>,
      },
      {
        key: "sections",
        content: (
          <Stack space="space.050">
            <Text>{r.sections.join(", ")}</Text>
            {r.unverified > 0 && <Lozenge appearance="moved">{`${r.unverified} to check by hand`}</Lozenge>}
          </Stack>
        ),
      },
      { key: "issues", content: <Text>{r.issues.join(", ")}</Text> },
      { key: r.lastChecked, content: <Text>{r.lastChecked ? timeAgo(r.lastChecked) : "-"}</Text> },
    ],
  }));

  return (
    <Box padding="space.200">
      <Stack space="space.200">
        <Text>
          Pages whose sections no longer match their Jira issues. Open a page and choose Review suggested fixes to apply,
          edit or dismiss each one.
        </Text>
        {error && (
          <SectionMessage appearance="warning">
            <Text>{error}</Text>
          </SectionMessage>
        )}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {overview && (
            <>
              <Lozenge appearance={overview.rows.length ? "removed" : "success"} isBold>
                {overview.rows.length === 1 ? "1 page needs attention" : `${overview.rows.length} pages need attention`}
              </Lozenge>
              <Lozenge appearance="success">{`${overview.upToDate} checked, no open findings`}</Lozenge>
              <Lozenge>{`${overview.notChecked} not checked yet`}</Lozenge>
            </>
          )}
          <Button appearance="subtle" isDisabled={loading} onClick={() => void load()}>
            {loading ? "Refreshing..." : "Refresh"}
          </Button>
        </Inline>
        {overview?.truncated && (
          <SectionMessage appearance="information">
            <Text>{`This space is large: only the ${overview.scanned} most recently edited pages were read.`}</Text>
          </SectionMessage>
        )}
        {overview && overview.rows.length > 0 && <DynamicTable head={head} rows={rows} rowsPerPage={20} />}
        {overview && overview.rows.length === 0 && !error && (
          <Text>
            No open findings in this space. Sentinel checks a page when a Jira issue it mentions or is linked to changes.
          </Text>
        )}
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
