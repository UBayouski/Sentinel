// Registers Sentinel's Teamwork Graph queries for both apps (the judged app and the Marketplace copy).
//
// The endpoint only accepts a logged-in browser session (API tokens are rejected), so:
//   1. Open https://<your-site>.atlassian.net in the browser, logged in as an app contributor.
//   2. Open DevTools → Console (F12). Chrome may ask you to type "allow pasting" first.
//   3. Paste this whole file and press Enter.
// It prints the `forge variables set` commands to run next. Re-running is safe: identical
// queries return the existing keys. The Cypher must match TWG_CYPHER in apps/sentinel/src/twg.ts.

(async () => {
  const apps = {
    main: "4984e5e6-fa64-4fe2-9a1b-2634ff2c3c4e",
    marketplace: "868e8118-32ec-4adc-8494-d96f0f7988c5",
  };
  const RELATED =
    "jira_work_item_has_child_jira_work_item|jira_work_item_links_jira_work_item|jira_work_item_blocks_jira_work_item";
  const issueParam = [{ name: "issueAri", type: "ARI", required: true }];
  const pageParam = [{ name: "pageAri", type: "ARI", required: true }];
  // variable → queries (name, cypher, params)
  const variables = {
    TWG_ISSUE_PAGES_QUERY: [
      ["sentinel-pages-link-issue", "MATCH (p:ConfluencePage)-[:content_entity_links_entity]->(w:JiraWorkItem {ari: $issueAri}) RETURN p", issueParam],
      ["sentinel-issue-links-pages", "MATCH (w:JiraWorkItem {ari: $issueAri})-[:content_entity_links_entity]->(p:ConfluencePage) RETURN p", issueParam],
    ],
    TWG_RELATED_PAGES_QUERY: [
      ["sentinel-related-out", `MATCH (w:JiraWorkItem {ari: $issueAri})-[:${RELATED}]->(r:JiraWorkItem) MATCH (p:ConfluencePage)-[:content_entity_links_entity]->(r) RETURN p, r LIMIT 25`, issueParam],
      ["sentinel-related-in", `MATCH (r:JiraWorkItem)-[:${RELATED}]->(w:JiraWorkItem {ari: $issueAri}) MATCH (p:ConfluencePage)-[:content_entity_links_entity]->(r) RETURN p, r LIMIT 25`, issueParam],
    ],
    TWG_PAGE_PEOPLE_QUERY: [
      ["sentinel-page-people", "MATCH (p:ConfluencePage {ari: $pageAri}) OPTIONAL MATCH (o:AtlassianUser)-[:atlassian_user_owns_confluence_page]->(p) OPTIONAL MATCH (c:AtlassianUser)-[:atlassian_user_contributed_to_confluence_page]->(p) RETURN collect(DISTINCT o) AS owners, collect(DISTINCT c) AS contributors", pageParam],
    ],
  };

  let failed = 0;
  for (const [label, uuid] of Object.entries(apps)) {
    const appId = `ari:cloud:ecosystem::app/${uuid}`;
    const commands = [];
    for (const [variable, queries] of Object.entries(variables)) {
      const keys = [];
      for (const [name, cypher, paramsSchema] of queries) {
        const res = await fetch("/gateway/api/twg/cypher-queries", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ appId, name, cypher, paramsSchema }),
        });
        const body = await res.json().catch(() => null);
        console.log(`[${label}] ${name}: HTTP ${res.status}`, body);
        if (body?.queryKey) keys.push(body.queryKey);
        else failed++;
      }
      // Quoted: in PowerShell an unquoted a,b becomes two arguments.
      if (keys.length) commands.push(`forge variables set -e production ${variable} "${keys.join(",")}"`);
    }
    const prefix = label === "main" ? "cd apps/sentinel && " : "node scripts/deploy-marketplace.mjs --forge ";
    console.log(`\n[${label}] run from sentinel/ (repeat with -e development if you use it):\n` +
      commands.map((c) => (label === "main" ? `  (cd apps/sentinel && ${c})` : `  ${prefix}${c.replace(/^forge /, "")}`)).join("\n"));
  }
  if (failed) console.warn(`\n${failed} quer${failed === 1 ? "y" : "ies"} failed to register. Copy the output above and share it.`);
})();
