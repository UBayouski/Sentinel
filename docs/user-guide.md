# Stale Doc Sentinel: user guide

Stale Doc Sentinel notices when a Jira change makes Confluence docs wrong. It shows which sections are outdated and why, and fixes them in one click. You can also work with it through the **Doc Steward** Rovo agent or any MCP client.

## Requirements

- An Atlassian Cloud site with **Jira** (required) and **Confluence**.
- **Rovo** on the site for the Doc Steward agent and the MCP tools. Everything else works without Rovo.
- A site admin to install the app. The Teamwork Graph permission may need an org admin.

## How it works

1. A Jira issue changes, for example its summary, description or a field you chose in settings.
2. Sentinel finds the Confluence pages linked to that issue:
   - pages the issue links to (remote links)
   - pages that mention the issue
   - pages Teamwork Graph connects to it
3. Forge LLM compares each page section with the change. Sections that still agree with Jira are left alone.
4. Outdated sections are flagged on the page, each with a reason and suggested replacement text.

Checks run in the background and take about a minute.

## In Confluence

- **Banner:** "N sections may be outdated after PAY-1", with the section names and the page's owner and contributors. Press **Review suggested fixes** to open the review.
- **Doc freshness** (under the page title): the same review, plus whether the page is up to date.
- For each section, the review shows:
  - why it is outdated
  - the current text
  - the suggested replacement
  - the buttons **Apply**, **Edit** and **Dismiss**
  
  **Apply all** fixes every plain-text section at once.
- **Apply** creates a new page version under your name and changes only that section. If someone edited the section after the check, Sentinel refuses to overwrite it.
- Each finding quotes the statement that is now wrong, and Sentinel checks that the quote is really in the section. If it isn't, the finding is marked for a person to check: its suggestion can't be applied with one click, but you can edit and apply your own text, or dismiss it.
- **Stale docs** (space sidebar → **Space apps**) lists every page in the space that has outdated sections, with the sections, the Jira issues that caused them and when they were checked.

## In Jira

Open an issue → **Apps** (under the title) → **Docs affected by this issue**:

- The pages checked against this issue, their status and when they were checked. Press **Refresh** to reload.
- **Review suggested fixes** shows each outdated section with **Apply**, **Edit** and **Dismiss**, the same as on the page.
- **Check docs now** compares the linked docs with the issue's current summary and description. Results appear within about a minute.
- **Docs of related issues:** pages linked to the issue's parent, children, linked and blocking issues, found with Teamwork Graph. For example, an epic change reaches docs written for its stories. Press **Check N against this issue** to check them.

## Doc Steward (Rovo agent)

On a Jira issue or Confluence page, open **Ask Rovo** → **Doc Steward**:

- "Which docs are stale because of this issue?"
- "Is this page still accurate?"
- "Apply the retry policy fix." Rovo asks you to confirm before anything changes.
- "Check the docs for this issue again."

## MCP tools

There are four tools: `find-stale-docs`, `check-docs-now`, `apply-doc-fix` and `dismiss-doc-finding`.

1. **An admin exposes the tools:** admin.atlassian.com → **Apps** → **Sites** → your site → **Connected apps** → **Stale Doc Sentinel** → **View app details** → **Tools**. Tick the tools you want and save.
2. **Connect your MCP client** to `https://mcp.atlassian.com/forge/868e8118-32ec-4adc-8494-d96f0f7988c5`. For example, in Claude Code:
   ```sh
   claude mcp add --transport http sentinel https://mcp.atlassian.com/forge/868e8118-32ec-4adc-8494-d96f0f7988c5
   ```
   Then sign in, pick your site and approve.
3. Name the issue key in your requests, for example "Which Confluence docs are outdated because of PAY-1?"

Changes are made as you, with the same safety check as the page UI.

## Settings (Jira admins)

Jira **Settings** (gear) → **Marketplace apps** → **Stale Doc Sentinel**:

- turn automatic checks on or off
- choose projects, and which fields trigger a check (including custom fields)
- limit checks to certain Confluence spaces, and cap the pages checked per change
- set the confidence threshold, and whether to show "maybe outdated" sections

The project list applies to every check, including "Check docs now" and the Rovo agent. Where Jira and Confluence hold separate installs of the app, the other settings apply to checks started from Jira (issue changes and the issue panel); a check started from the Rovo agent in Confluence or an MCP client uses the defaults and says so.

## Privacy and permissions

- Runs entirely on Atlassian (Forge and Forge LLM). No data leaves Atlassian.
- Users only see findings for pages they can view. Fixes are written as the user, never as the app.
- Findings are stored on the page itself as a page property, so they follow Confluence permissions.
- Full policy: [privacy.md](privacy.md).

## Support

Report problems or ask questions at https://github.com/UBayouski/Sentinel/issues. Support hours and response targets: [support.md](support.md).
