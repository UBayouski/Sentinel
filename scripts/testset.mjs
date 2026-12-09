#!/usr/bin/env node
// Runs Sentinel's labelled test set (scripts/testset-cases.mjs) against an installed copy of the app.
//
//   node scripts/testset.mjs --create   project, space, one issue + linked page per case
//   node scripts/testset.mjs --change   make each case's Jira change (this triggers Sentinel)
//   node scripts/testset.mjs --read     read the findings from the pages and score them
//   node scripts/testset.mjs --delete   delete the test project and space
//
// Reads ATLASSIAN_SITE, ATLASSIAN_EMAIL, ATLASSIAN_API_TOKEN from .env (environment wins).
// State: scripts/.seed-state.testset.<site>.json. Results: scripts/testset-results.<site>.json.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CASES } from "./testset-cases.mjs";

const here = dirname(fileURLToPath(import.meta.url));
loadEnv(join(here, "..", ".env"));
const SITE = required("ATLASSIAN_SITE").replace(/^https?:\/\//, "").replace(/\/$/, "");
const AUTH = "Basic " + Buffer.from(`${required("ATLASSIAN_EMAIL")}:${required("ATLASSIAN_API_TOKEN")}`).toString("base64");
const PROJECT = process.env.TESTSET_PROJECT ?? "SDT";
const SPACE = process.env.TESTSET_SPACE ?? "SDT";
const STATE_FILE = join(here, `.seed-state.testset.${SITE}.json`);
const RESULT_FILE = join(here, `testset-results.${SITE}.json`);
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { cases: {} };
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const casesHash = createHash("sha256").update(readFileSync(join(here, "testset-cases.mjs"))).digest("hex").slice(0, 16);

const mode = process.argv[2];
if (mode === "--create") await create();
else if (mode === "--change") await change();
else if (mode === "--read") await read();
else if (mode === "--delete") await remove();
else {
  console.error("Usage: node scripts/testset.mjs --create | --change | --read | --delete");
  process.exit(1);
}

async function create() {
  const me = await api("GET", "/rest/api/3/myself");
  if (!(await api("GET", `/rest/api/3/project/${PROJECT}`, undefined, { allow404: true }))) {
    await api("POST", "/rest/api/3/project", {
      key: PROJECT,
      name: "Sentinel test set",
      projectTypeKey: "software",
      projectTemplateKey: "com.pyxis.greenhopper.jira:gh-simplified-kanban-classic",
      leadAccountId: me.accountId,
      assigneeType: "UNASSIGNED",
    });
    log(`created Jira project ${PROJECT}`);
  }
  let space = (await api("GET", `/wiki/api/v2/spaces?keys=${SPACE}`)).results?.[0];
  if (!space) {
    await api("POST", "/wiki/rest/api/space", { key: SPACE, name: "Sentinel test set" });
    space = (await api("GET", `/wiki/api/v2/spaces?keys=${SPACE}`)).results?.[0];
    log(`created Confluence space ${SPACE}`);
  }
  const types = await api("GET", `/rest/api/3/issue/createmeta/${PROJECT}/issuetypes`);
  const list = types.issueTypes ?? types.values ?? [];
  const type = list.find((t) => t.name === "Task") ?? list.find((t) => !t.subtask);

  for (const c of CASES) {
    const s = (state.cases[c.id] ??= {});
    if (!s.issueKey) {
      const summary = c.field === "summary" ? c.from : c.summary;
      const description = c.field === "summary" ? c.description : c.from;
      const issue = await api("POST", "/rest/api/3/issue", {
        fields: { project: { key: PROJECT }, issuetype: { id: type.id }, summary, description: adfDoc([para(description)]) },
      });
      s.issueKey = issue.key;
      save();
    }
    if (!s.pageId) {
      const page = await api("POST", "/wiki/api/v2/pages", {
        spaceId: space.id,
        status: "current",
        title: c.page,
        body: { representation: "atlas_doc_format", value: JSON.stringify(pageDoc(c, s.issueKey)) },
      });
      s.pageId = page.id;
      s.pageUrl = `https://${SITE}/wiki${page._links?.webui ?? ""}`;
      save();
    }
    if (!s.linked) {
      await api("POST", `/rest/api/3/issue/${s.issueKey}/remotelink`, {
        globalId: `pageId=${s.pageId}`,
        application: { type: "com.atlassian.confluence", name: "Confluence" },
        relationship: "Wiki Page",
        object: { url: s.pageUrl, title: c.page },
      });
      s.linked = true;
      save();
    }
    log(`${c.id}: ${s.issueKey} → page ${s.pageId}`);
  }
}

async function change() {
  state.changedAt = new Date().toISOString();
  for (const c of CASES) {
    const s = state.cases[c.id];
    if (!s?.issueKey) throw new Error(`Run --create first (${c.id}).`);
    for (const value of c.via ? [c.via, c.to] : [c.to]) {
      const fields = c.field === "summary" ? { summary: value } : { description: adfDoc([para(value)]) };
      await api("PUT", `/rest/api/3/issue/${s.issueKey}`, { fields });
      // A reverted case needs the first check finished before the value goes back.
      if (c.via && value === c.via) await sleep(90_000);
      else await sleep(1500);
    }
    log(`${c.id}: changed ${s.issueKey}`);
  }
  save();
}

async function read() {
  const rows = [];
  for (const c of CASES) {
    const s = state.cases[c.id];
    const prop = await api("GET", `/wiki/api/v2/pages/${s.pageId}/properties?key=sentinel-findings`);
    const checks = prop.results?.[0]?.value?.checks ?? [];
    const check = checks.find((k) => k.issueKey === s.issueKey);
    const findings = check?.findings ?? [];
    for (const sec of c.sections) {
      const f = findings.find((x) => x.heading === sec.h);
      rows.push({
        case: c.id,
        issue: s.issueKey,
        heading: sec.h,
        label: sec.label,
        kind: sec.kind ?? "",
        pageChecked: Boolean(check),
        got: f ? f.status : "none",
        confidence: f?.confidence ?? null,
        quoteFound: f ? f.quoteFound ?? null : null,
        complex: f ? f.complex ?? null : null,
        hasFix: f ? Boolean(f.suggestedText) : null,
      });
    }
    const known = new Set(c.sections.map((x) => x.h));
    for (const f of findings) {
      if (!known.has(f.heading)) {
        rows.push({ case: c.id, issue: s.issueKey, heading: f.heading ?? "(intro)", label: "keep", kind: "intro line", pageChecked: true, got: f.status, confidence: f.confidence, quoteFound: f.quoteFound ?? null, complex: f.complex ?? null, hasFix: Boolean(f.suggestedText) });
      }
    }
  }
  const stale = rows.filter((r) => r.label === "stale");
  const keep = rows.filter((r) => r.label === "keep");
  const amb = rows.filter((r) => r.label === "ambiguous");
  const summary = {
    site: SITE,
    readAt: new Date().toISOString(),
    changedAt: state.changedAt,
    casesHash,
    cases: CASES.length,
    pagesChecked: new Set(rows.filter((r) => r.pageChecked).map((r) => r.case)).size,
    stale: { total: stale.length, outdated: stale.filter((r) => r.got === "outdated").length, uncertain: stale.filter((r) => r.got === "uncertain").length, missed: stale.filter((r) => r.got === "none").length },
    keep: { total: keep.length, flaggedOutdated: keep.filter((r) => r.got === "outdated").length, flaggedUncertain: keep.filter((r) => r.got === "uncertain").length },
    ambiguous: { total: amb.length, outdated: amb.filter((r) => r.got === "outdated").length, uncertain: amb.filter((r) => r.got === "uncertain").length, none: amb.filter((r) => r.got === "none").length },
    quoteNotFound: rows.filter((r) => r.quoteFound === false).length,
    outdatedWithoutFix: rows.filter((r) => r.got === "outdated" && r.hasFix === false).length,
  };
  writeFileSync(RESULT_FILE, JSON.stringify({ summary, rows }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  console.log("\nMisses and false alarms:");
  for (const r of rows) {
    const bad = (r.label === "stale" && r.got !== "outdated") || (r.label === "keep" && r.got !== "none");
    if (bad) console.log(`  ${r.case} | ${r.heading} | label ${r.label}${r.kind ? ` (${r.kind})` : ""} | got ${r.got}${r.confidence !== null ? ` @${r.confidence}` : ""}${r.pageChecked ? "" : " | page not checked"}`);
  }
  console.log(`\nSaved ${RESULT_FILE}`);
}

async function remove() {
  await api("DELETE", `/rest/api/3/project/${PROJECT}`, undefined, { allow404: true });
  log(`deleted Jira project ${PROJECT} (it stays in Jira's trash for 60 days)`);
  await api("DELETE", `/wiki/rest/api/space/${SPACE}`, undefined, { allow404: true });
  log(`deleted Confluence space ${SPACE}`);
}

// ---------------------------------------------------------------------------

function pageDoc(c, issueKey) {
  const nodes = [para(`Tracks ${issueKey}. Owner: product team.`)];
  for (const s of c.sections) {
    nodes.push(heading(2, s.h));
    if (typeof s.body === "string") nodes.push(para(s.body));
    else if (Array.isArray(s.body)) nodes.push(bullets(s.body));
    else nodes.push(table(s.body.table));
  }
  return adfDoc(nodes);
}
function adfDoc(content) {
  return { type: "doc", version: 1, content };
}
function para(text) {
  return { type: "paragraph", content: [{ type: "text", text }] };
}
function heading(level, text) {
  return { type: "heading", attrs: { level }, content: [{ type: "text", text }] };
}
function bullets(items) {
  return { type: "bulletList", content: items.map((t) => ({ type: "listItem", content: [para(t)] })) };
}
function table(rows) {
  return {
    type: "table",
    content: rows.map((cells, i) => ({
      type: "tableRow",
      content: cells.map((t) => ({ type: i === 0 ? "tableHeader" : "tableCell", content: [para(t)] })),
    })),
  };
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function api(method, path, body, { allow404 = false } = {}) {
  const res = await fetch(`https://${SITE}${path}`, {
    method,
    headers: { Authorization: AUTH, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (allow404 && res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}
function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
function required(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return v;
}
function log(msg) {
  console.log(`✔ ${msg}`);
}
