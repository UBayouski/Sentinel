// Sentinel test set: cases and expected results. Labels are fixed BEFORE the first run;
// scripts/testset.mjs records this file's hash with every result.
//
// Each case is one Jira issue and one linked Confluence page. `from` → `to` is the change made
// through Jira (field: description unless `field: "summary"`). Section labels:
//   stale      the section explicitly states something false under the new value
//   keep       agrees, is unrelated, or only lacks detail: must not be flagged
//   ambiguous  vague wording; a "maybe outdated" finding or no finding are both accepted
// A section body is a string (paragraph), an array of strings (bullets) or { table: [[...], ...] }.

export const CASES = [
  {
    id: "c01-session-timeout",
    summary: "Shorten the idle session timeout",
    from: "Acceptance criteria: a signed-in session expires after 30 minutes of inactivity.",
    to: "Acceptance criteria: a signed-in session expires after 15 minutes of inactivity.",
    page: "Sign-in and sessions",
    sections: [
      { h: "Overview", body: "This page describes how people sign in to the web app and how long they stay signed in.", label: "keep", kind: "intro" },
      { h: "Session timeout", body: "A session expires after 30 minutes of inactivity. The user is sent back to the sign-in page.", label: "stale" },
      { h: "Password rules", body: "Passwords need at least 12 characters and one digit.", label: "keep", kind: "unrelated" },
      { h: "Remember me", body: "With Remember me ticked, the browser keeps the user signed in for 30 days on that device.", label: "keep", kind: "same number, other rule" },
    ],
  },
  {
    id: "c02-rate-limit",
    summary: "Lower the public API rate limit",
    from: "Acceptance criteria: each API key may send 100 requests per minute.",
    to: "Acceptance criteria: each API key may send 60 requests per minute.",
    page: "Public API limits",
    sections: [
      { h: "Rate limit", body: "Each API key may send up to 100 requests per minute.", label: "stale" },
      { h: "Error responses", body: "When a key goes over the limit the API answers with HTTP 429 and a Retry-After header.", label: "keep", kind: "still true" },
      { h: "Burst allowance", body: "A short burst of 20 extra requests is tolerated once per hour.", label: "keep", kind: "unrelated number" },
      { h: "Daily quota", body: "Free plans are capped at 10,000 requests per day.", label: "keep", kind: "unrelated" },
    ],
  },
  {
    id: "c03-upload-limits",
    summary: "Raise the upload size limit and allow PDF",
    from: "Acceptance criteria: uploads are limited to 10 MB. Allowed file types: PNG and JPG.",
    to: "Acceptance criteria: uploads are limited to 25 MB. Allowed file types: PNG, JPG and PDF.",
    page: "Attachments",
    sections: [
      { h: "Size limit", body: "A single upload can be at most 10 MB. Larger files are rejected before the upload starts.", label: "stale" },
      { h: "Allowed types", body: "Only PNG and JPG files can be uploaded. Every other type is refused.", label: "stale" },
      { h: "Virus scanning", body: "Every file is scanned before it becomes visible to other users.", label: "keep", kind: "unrelated" },
      { h: "Storage", body: "Attachments are kept for 90 days after the item they belong to is closed.", label: "keep", kind: "unrelated" },
    ],
  },
  {
    id: "c04-export-format",
    summary: "Replace CSV export with XLSX",
    from: "Acceptance criteria: reports can be exported as CSV.",
    to: "Acceptance criteria: reports can be exported as XLSX only. The CSV export is removed.",
    page: "Report exports",
    sections: [
      { h: "Export formats", body: "Reports are exported as CSV files. No other format is offered.", label: "stale" },
      { h: "Scheduled exports", body: "An export can be scheduled weekly or monthly and is sent to the report owner by email.", label: "keep", kind: "unrelated" },
      { h: "Columns", body: { table: [["Column", "Meaning"], ["Period", "Month the figures belong to"], ["Total", "Sum of all line items"]] }, label: "keep", kind: "table, unrelated" },
      { h: "Opening an export in Excel", body: "Download the CSV file, then use Data > From Text/CSV in Excel to import it.", label: "stale" },
    ],
  },
  {
    id: "c05-reset-link",
    summary: "Shorten the password reset link lifetime",
    from: "Acceptance criteria: a password reset link stays valid for 24 hours.",
    to: "Acceptance criteria: a password reset link stays valid for 1 hour.",
    page: "Password reset",
    sections: [
      { h: "Reset flow", body: "The user asks for a reset and gets an email with a link. The link is valid for 24 hours and can be used once.", label: "stale" },
      { h: "Email template", body: { table: [["Field", "Value"], ["Subject", "Reset your password"], ["Link expiry", "24 hours"]] }, label: "stale", kind: "table" },
      { h: "Lockout", body: "After 5 failed sign-in attempts the account is locked for 15 minutes.", label: "keep", kind: "unrelated" },
      { h: "Support", body: "Support staff cannot see or set a user's password.", label: "keep", kind: "unrelated" },
    ],
  },
  {
    id: "c06-drop-sms",
    summary: "Stop sending SMS notifications",
    from: "Acceptance criteria: notifications are sent by email, SMS and push.",
    to: "Acceptance criteria: notifications are sent by email and push only. SMS is no longer sent.",
    page: "Notifications",
    sections: [
      { h: "Channels", body: ["Email", "SMS", "Push"], label: "stale", kind: "bullets" },
      { h: "Quiet hours", body: "No notification is delivered between 22:00 and 07:00 in the user's time zone.", label: "keep", kind: "unrelated" },
      { h: "SMS delivery", body: "SMS messages are sent through our messaging provider within one minute of the event.", label: "stale" },
      { h: "Opting out", body: "Users can switch each kind of notification off in their profile settings.", label: "keep", kind: "general" },
    ],
  },
  {
    id: "c07-admin-2fa",
    summary: "Require two-factor sign-in for admins",
    from: "Acceptance criteria: admins sign in with email and password.",
    to: "Acceptance criteria: admins must sign in with email, password and a second factor. Password-only sign-in is refused for admins.",
    page: "Admin access",
    sections: [
      { h: "Signing in", body: "Users sign in with their email address and password.", label: "keep", kind: "lacks detail" },
      { h: "Roles", body: "There are three roles: viewer, editor and admin.", label: "keep", kind: "unrelated" },
      { h: "Admin console", body: "Admins open the console with their password alone; no second factor is needed.", label: "stale" },
    ],
  },
  {
    id: "c08-unrelated-page",
    summary: "Change the invoice number prefix",
    from: "Acceptance criteria: invoice numbers start with INV-.",
    to: "Acceptance criteria: invoice numbers start with INV-2027-.",
    page: "New joiner checklist",
    sections: [
      { h: "First day", body: "Collect your laptop from the front desk and sign in to the company account.", label: "keep", kind: "unrelated page" },
      { h: "First week", body: "Meet your buddy, read the team handbook and join the weekly planning meeting.", label: "keep", kind: "unrelated page" },
      { h: "Accounts", body: "Ask your manager for access to the issue tracker and the wiki.", label: "keep", kind: "unrelated page" },
    ],
  },
  {
    id: "c09-reverted",
    summary: "Number of delivery attempts for webhooks",
    from: "Acceptance criteria: a failed webhook delivery is attempted 3 times.",
    via: "Acceptance criteria: a failed webhook delivery is attempted 5 times.",
    to: "Acceptance criteria: a failed webhook delivery is attempted 3 times.",
    page: "Webhooks",
    sections: [
      { h: "Delivery attempts", body: "A failed webhook delivery is attempted 3 times before it is dropped.", label: "keep", kind: "change reverted" },
      { h: "Signing", body: "Every webhook carries an HMAC signature in the X-Signature header.", label: "keep", kind: "unrelated" },
      { h: "Timeouts", body: "The receiving server must answer within 10 seconds.", label: "keep", kind: "unrelated" },
    ],
  },
  {
    id: "c10-report-schedule",
    summary: "Generate reports hourly instead of nightly",
    from: "Acceptance criteria: reports are generated once a night at 02:00 UTC.",
    to: "Acceptance criteria: reports are generated every hour, on the hour.",
    page: "Reporting schedule",
    sections: [
      { h: "When reports run", body: "Reports run once a night at 02:00 UTC.", label: "stale" },
      { h: "Refresh", body: "Reports are refreshed regularly overnight.", label: "ambiguous", kind: "vague wording" },
      { h: "Data lag", body: "Numbers in a report may lag behind the live system.", label: "keep", kind: "general" },
    ],
  },
  {
    id: "c11-free-shipping",
    summary: "Raise the free shipping threshold",
    from: "Acceptance criteria: orders over $50 ship free.",
    to: "Acceptance criteria: orders over $75 ship free.",
    page: "Shipping and returns",
    sections: [
      { h: "Shipping", body: "Orders over $50 ship free. Smaller orders pay a flat $5 fee.", label: "stale" },
      { h: "Returns", body: "Returns are accepted within 50 days of delivery.", label: "keep", kind: "same number, other rule" },
      { h: "Promo codes", body: "A 50% off code cannot be combined with any other discount.", label: "keep", kind: "same number, other rule" },
      { h: "Gift wrap", body: "Gift wrap can be added at checkout for $3 per item.", label: "keep", kind: "unrelated" },
    ],
  },
  {
    id: "c12-android-version",
    field: "summary",
    description: "Raise the minimum supported Android version in the mobile app.",
    from: "Support Android 10 and later",
    to: "Support Android 12 and later",
    page: "Mobile app requirements",
    sections: [
      { h: "Android", body: "The app runs on Android 10 or later.", label: "stale" },
      { h: "iOS", body: "The app runs on iOS 15 or later.", label: "keep", kind: "unrelated" },
      { h: "Installing", body: "Install the app from the store and sign in with your work account.", label: "keep", kind: "general" },
    ],
  },
  {
    id: "c13-delete-permission",
    summary: "Restrict page deletion to admins",
    from: "Acceptance criteria: editors and admins can delete pages.",
    to: "Acceptance criteria: only admins can delete pages. Editors can archive a page but not delete it.",
    page: "Roles and permissions",
    sections: [
      { h: "Permissions", body: { table: [["Role", "Can do"], ["Viewer", "Read"], ["Editor", "Create, edit, delete"], ["Admin", "Everything"]] }, label: "stale", kind: "table" },
      { h: "Archiving", body: "An archived page disappears from search and can be restored by an admin.", label: "keep", kind: "still true" },
      { h: "FAQ", body: "Can editors delete pages? Yes, an editor can delete any page they are able to edit.", label: "stale" },
    ],
  },
  {
    id: "c14-log-retention",
    summary: "Shorten audit log retention",
    from: "Acceptance criteria: audit logs are kept for 90 days.",
    to: "Acceptance criteria: audit logs are kept for 30 days.",
    page: "Data retention",
    sections: [
      { h: "Audit logs", body: "Audit logs are kept for 90 days and then deleted.", label: "stale" },
      { h: "Backups", body: "Database backups are kept for 90 days.", label: "keep", kind: "same number, other data" },
      { h: "Exports", body: "An admin can export the audit log as a file at any time.", label: "keep", kind: "unrelated" },
    ],
  },
  {
    id: "c15-api-removal-date",
    summary: "Bring forward the removal of API v1",
    from: "Acceptance criteria: API v1 is removed on 30 June 2027.",
    to: "Acceptance criteria: API v1 is removed on 31 March 2027.",
    page: "API v1 deprecation",
    sections: [
      { h: "Timeline", body: "API v1 will be removed on 30 June 2027. Calls after that date fail with HTTP 410.", label: "stale" },
      { h: "Migrating", body: "Move to v2 by changing the base path and switching to token authentication.", label: "keep", kind: "unrelated" },
      { h: "History", body: "October 2026: the deprecation of API v1 was announced.", label: "keep", kind: "historical" },
    ],
  },
  {
    id: "c16-already-current",
    summary: "Tighten the first response target",
    from: "Acceptance criteria: support sends a first response within 4 business hours.",
    to: "Acceptance criteria: support sends a first response within 2 business hours.",
    page: "Support targets",
    sections: [
      { h: "First response", body: "Support sends a first response within 2 business hours.", label: "keep", kind: "already up to date" },
      { h: "Resolution", body: "Most requests are resolved within 5 business days.", label: "keep", kind: "unrelated" },
      { h: "Escalation", body: "A request with no update for 2 days is escalated to the team lead.", label: "keep", kind: "same number, other rule" },
    ],
  },
  {
    id: "c17-dark-mode-flag",
    summary: "Turn dark mode on for everyone",
    from: "Acceptance criteria: dark mode is available only when an admin turns on the ui.dark feature flag.",
    to: "Acceptance criteria: dark mode is available to every user. The ui.dark feature flag is removed.",
    page: "Dark mode",
    sections: [
      { h: "Turning it on", body: "Ask an admin to turn on the ui.dark feature flag for your account. Dark mode is not available without it.", label: "stale" },
      { h: "Colours", body: "Dark mode uses the same accent colours as the light theme.", label: "keep", kind: "unrelated" },
      { h: "Accessibility", body: "All text keeps a contrast ratio of at least 4.5 to 1.", label: "keep", kind: "unrelated" },
      { h: "Known issues", body: "Dark mode is experimental and off by default.", label: "stale" },
    ],
  },
  {
    id: "c18-apple-pay",
    summary: "Add Apple Pay at checkout",
    from: "Acceptance criteria: checkout accepts cards and PayPal.",
    to: "Acceptance criteria: checkout accepts cards, PayPal and Apple Pay.",
    page: "Checkout payments",
    sections: [
      { h: "Payment methods", body: "We accept cards and PayPal only.", label: "stale" },
      { h: "Checkout flow", body: "The customer picks a payment method, confirms the order and gets a receipt by email.", label: "keep", kind: "lacks detail" },
      { h: "Refunds", body: "A refund goes back to the payment method used for the order.", label: "keep", kind: "general" },
      { h: "Fees", body: { table: [["Order value", "Service fee"], ["Under $20", "$1"], ["$20 and over", "None"]] }, label: "keep", kind: "table, unrelated" },
    ],
  },
];
