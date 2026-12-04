import api, { route } from "@forge/api";
import Resolver from "@forge/resolver";
import { DEFAULT_SETTINGS, FIELD_OPTIONS, getSettings, saveSettings, type Settings } from "./settings";

// Backend for the Jira admin page only (jira:adminPage is limited to Jira admins).
const resolver = new Resolver();

resolver.define("getSettings", async () => {
  const [settings, projects, spaces] = await Promise.all([getSettings(), listProjects(), listSpaces()]);
  return { settings, defaults: DEFAULT_SETTINGS, fieldOptions: FIELD_OPTIONS.map(({ value, label }) => ({ value, label })), projects, spaces };
});

resolver.define("saveSettings", async ({ payload }) => {
  const saved = await saveSettings(payload as Partial<Settings>);
  console.log("[settings] saved");
  return { ok: true, settings: saved };
});

/** Projects the admin can see, for the picker. */
async function listProjects(): Promise<{ value: string; label: string }[]> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100&orderBy=name`);
    if (!res.ok) return [];
    const body = (await res.json()) as { values: { key: string; name: string }[] };
    return body.values.map((p) => ({ value: p.key, label: `${p.name} (${p.key})` }));
  } catch {
    return [];
  }
}

/**
 * Confluence spaces the admin can see, found with CQL search (covered by search:confluence).
 * Empty if Confluence isn't reachable from here.
 */
async function listSpaces(): Promise<{ value: string; label: string }[]> {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${"type = space"}&limit=100`);
    if (!res.ok) {
      console.warn(`[settings] space list failed: HTTP ${res.status}`);
      return [];
    }
    const body = (await res.json()) as { results: { space?: { key?: string; name?: string } }[] };
    return body.results
      .flatMap((r) => (r.space?.key ? [{ value: r.space.key, label: `${r.space.name ?? r.space.key} (${r.space.key})` }] : []))
      .sort((a, b) => a.label.localeCompare(b.label));
  } catch (e) {
    console.warn("[settings] space list failed", String(e));
    return [];
  }
}

export const settingsResolver = resolver.getDefinitions();
