# Security and incident response

This is the security and incident response plan for **Stale Doc Sentinel**. It follows Atlassian's
[app security incident management guidelines](https://developer.atlassian.com/platform/marketplace/app-security-incident-management-guidelines/)
and the [Marketplace security bug fix policy](https://developer.atlassian.com/platform/marketplace/security-bugfix-policy/).

## Reporting a security issue

Email **support@bayouski.net** with "Security" in the subject. Please do not open a public GitHub issue for a
vulnerability. You will get a first response within 24 hours on business days.

## How the app is built

- Runs entirely on Atlassian Forge: no servers of our own and no external egress. Under the
  [Forge shared responsibility model](https://developer.atlassian.com/platform/forge/shared-responsibility-model/),
  Atlassian runs and secures the infrastructure, network and runtime, and encrypts Forge storage at rest.
- AI checks use Atlassian's Forge LLM service, so page content is processed within Atlassian.
- Users only see findings for pages they can view. Documentation fixes are applied with the user's own
  permissions. The app stores its findings as a Confluence page property and an issue-to-page index in Forge
  storage. See [privacy.md](privacy.md) for the full list.
- Logs contain issue keys, page IDs and counts, never credentials, tokens or account details.
- Code is scanned with GitHub CodeQL on every push, GitHub secret scanning is on, and dependencies are checked
  with `pnpm audit` before each release.

## Vulnerabilities

A reported or discovered vulnerability is triaged with a CVSS score and fixed within Atlassian's deadlines for
cloud apps, counted from when it is reported or triaged:

| Severity | CVSS | Fixed within |
|---|---|---|
| Critical | 9.0 and above | 10 days |
| High | 7.0 to 8.9 | 4 weeks |
| Medium | 4.0 to 6.9 | 12 weeks |
| Low | below 4.0 | 25 weeks |

Vulnerabilities raised by Atlassian arrive as AMS tickets on ecosystem.atlassian.net and are answered there.
For a critical vulnerability, customers are notified using Atlassian's
[vulnerability notification template](https://developer.atlassian.com/platform/marketplace/app-vulnerability-notification-template/).

## Incidents

An incident is any event where customer data may have been accessed, changed or exposed without permission,
or where the app is used to do so.

1. **Investigate.** Find the root cause, whether customer data may be affected, how long the issue was present,
   and which customers are affected. Start from the Forge logs (kept 30 days) and invocation metrics in the
   developer console.
2. **Notify Atlassian within 24 hours** with a P1 ticket in the
   [Atlassian ecosystem service desk](https://ecosystem.atlassian.net/servicedesk/customer/portal/34/group/3534/create/4180).
   Include what is known of: incident type and scope, whether customer data was affected and how many customers,
   data types involved, containment taken or planned, expected resolution time, root cause, the customer
   communication plan, preventive actions, and a contact (email and phone). Send what is known and update the
   ticket as more is learned.
3. **Contain** as quickly as possible. This can mean deploying a fix, disabling a feature, or asking Atlassian
   to temporarily restrict or delist the app. Update Atlassian at least every 6 hours until contained.
4. **Remediate** the root cause and anything that let it happen.
5. **Notify affected customers**, aiming for within 72 hours of identifying the incident, using Atlassian's
   [incident communication template](https://developer.atlassian.com/platform/marketplace/app-security-incident-communication-template/).
   Any legal duty to notify users or data protection authorities is met on top of this.
6. **Review** after the incident: indicators of compromise, lessons learned and logging improvements. Findings
   are added to the same Atlassian ticket.

## Routine checks

| Check | How often | What is done |
|---|---|---|
| Access review | Every quarter | Check who can reach the app and its code: contributors of both Forge apps in the developer console, collaborators, deploy keys, webhooks and Actions secrets of the GitHub repositories, and active Atlassian API tokens. Remove anything not needed. |
| SBOM | Every production release | Run `pnpm sbom` and commit the updated `sbom.cdx.json` (CycloneDX 1.5, production dependencies) with the release, together with a clean `pnpm audit --prod`. |
| Incident plan test | Every year | Walk through a realistic incident scenario against this plan, check every link and contact still works, and fix what the walkthrough shows. |

Log:

| Date | Check | Result |
|---|---|---|
| 2026-12-07 | Access review | Forge apps (judges' copy and Marketplace copy): 1 contributor, the owner. GitHub repositories Sentinel, Impact and context-diff: owner only, no deploy keys, webhooks, Actions secrets or pending invitations. No changes needed. |
| 2026-12-07 | SBOM | `sbom.cdx.json`: 168 components; `pnpm audit --prod` reports no known vulnerabilities. |
| 2026-12-07 | Incident plan test | Scenario: a customer reports that the Doc Steward applied a fix to a page they cannot view. Walked through: investigation starts from the Forge logs and invocation metrics in the developer console; the P1 service desk form opens; containment is to disable the `apply-doc-fix` action and deploy to both apps; the customer communication template link works. Gap found: the plan said the phone number is kept in the Partner Portal, but the portal has no phone field. Fixed: the phone number goes in the P1 ticket, and the Security contact is set in the security questionnaire. |

## Contacts

- Security contact: Uladzislau Bayouski, support@bayouski.net. This is also the app's Security contact in the
  Marketplace partner security questionnaire. A phone number is given in the P1 ticket itself, not here.
- Atlassian: the ecosystem service desk linked above; AMS tickets on ecosystem.atlassian.net.

This plan is reviewed at least once a year and after every incident.
