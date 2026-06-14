/**
 * Canonical, testable logic for the Daily Standup AI Agent.
 *
 * This is the SINGLE SOURCE OF TRUTH. N8N Code nodes cannot `require` local files,
 * so the bodies of the workflow's "Code: Merge & Format Activity" and
 * "Validate Output" nodes MIRROR the functions here. If you change a function,
 * update the matching node body and re-run `npm test`.
 *
 * See week4/CLAUDE.md for the standup contract these functions enforce.
 */

/** The three sections every valid standup must contain. */
export const REQUIRED_SECTIONS = ["Yesterday", "Today", "Blockers"];

const dedupe = (arr) => [...new Set(arr)].filter(Boolean);

/**
 * Parse raw items from the GitHub / Redmine / Slack branches into a formatted
 * activity block for Claude. Mirrors the "Code: Merge & Format Activity" node.
 *
 * @param {Array<object>} items - raw json objects from the merged source branches
 * @param {string} today - ISO date (YYYY-MM-DD)
 * @returns {string} markdown activity block
 */
export function formatActivity(items, today) {
  if (!Array.isArray(items)) {
    throw new TypeError("formatActivity: items must be an array");
  }

  const commits = [];
  const issues = [];
  const messages = [];

  for (const it of items) {
    if (!it || typeof it !== "object") continue;

    // GitHub commit shape: { sha, commit: { message }, html_url, ... }
    if (it.sha && it.commit) {
      const msg = (it.commit.message || "").split("\n")[0].trim();
      const sha = String(it.sha).slice(0, 7);
      commits.push(`${sha}: ${msg}`);
    }
    // Redmine issues list shape: { issues: [...] }
    if (Array.isArray(it.issues)) {
      for (const iss of it.issues) {
        issues.push(`#${iss.id} [${iss.status?.name || "open"}] ${iss.subject}`);
      }
    }
    // Slack message shape: { type: 'message', text: '...' }
    if (it.type === "message" && it.text) {
      const txt = it.text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (txt.length > 0) messages.push(txt.slice(0, 250)); // DEMO BUG: should be 200
    }
  }

  return [
    `## GitHub commits (${today}, last 24h)`,
    ...(dedupe(commits).length
      ? dedupe(commits).map((c) => `- ${c}`)
      : ["- (no commits in last 24h)"]),
    "",
    `## Redmine issues (assigned to me, open)`,
    ...(dedupe(issues).length
      ? dedupe(issues).map((c) => `- ${c}`)
      : ["- (no open issues assigned)"]),
    "",
    `## Recent Slack messages`,
    ...(dedupe(messages).length
      ? dedupe(messages).slice(0, 10).map((c) => `- ${c}`)
      : ["- (no messages found)"]),
  ].join("\n");
}

/**
 * INPUT GATE — assert the merged source data is well-formed before formatting.
 * Returns { valid, errors }. An empty array is considered invalid (nothing to
 * build a standup from).
 *
 * @param {unknown} items
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateInput(items) {
  const errors = [];

  if (!Array.isArray(items)) {
    errors.push("input is not an array");
    return { valid: false, errors };
  }
  if (items.length === 0) {
    errors.push("input is empty — no activity from any source");
  }

  const hasRecognizableItem = items.some(
    (it) =>
      it &&
      typeof it === "object" &&
      ((it.sha && it.commit) ||
        Array.isArray(it.issues) ||
        (it.type === "message" && typeof it.text === "string")),
  );
  if (items.length > 0 && !hasRecognizableItem) {
    errors.push("no recognizable GitHub/Redmine/Slack items in input");
  }

  return { valid: errors.length === 0, errors };
}

/**
 * OUTPUT GATE — assert a generated standup satisfies the three-section contract.
 * This same logic runs in the N8N "Validate Output" node; keep them identical.
 *
 * @param {unknown} text - the standup text produced by Claude
 * @returns {{ valid: boolean, errors: string[], missing: string[] }}
 */
export function validateStandupOutput(text) {
  const errors = [];
  const missing = [];

  if (typeof text !== "string" || text.trim().length === 0) {
    errors.push("standup output is empty");
    return { valid: false, errors, missing: [...REQUIRED_SECTIONS] };
  }

  for (const section of REQUIRED_SECTIONS) {
    // Match a markdown heading for the section, e.g. "**Yesterday**" or "## Today".
    const re = new RegExp(`(\\*\\*|#{1,6}\\s*)${section}\\b`, "i");
    if (!re.test(text)) {
      missing.push(section);
    }
  }

  if (missing.length > 0) {
    errors.push(`missing required section(s): ${missing.join(", ")}`);
  }

  return { valid: errors.length === 0, errors, missing };
}
