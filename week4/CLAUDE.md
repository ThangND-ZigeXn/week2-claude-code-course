# CLAUDE.md — Daily Standup AI Agent

Context & agent-notes for the N8N + Claude Code standup bot. This file is the **L3/L4 foundation**
(Context & Compounding Engineering) that the Level-6 harness depends on. Read it before modifying the
workflow, the validation logic, or the MCP server.

## Purpose

A bidirectional Daily Standup agent. On a schedule (9 AM, Mon–Fri) or on demand (via the
`run_standup_workflow` MCP tool), it gathers a developer's recent activity, asks Claude to write a
concise standup, validates the result, and delivers it — keeping memory of the previous day's standup
for continuity.

## Architecture

```
Schedule / Webhook ─┬─> GitHub: Commits (24h) ─┐
                    ├─> Redmine: My Issues ─────┼─> Merge ─> Code: Merge & Format Activity
                    └─> Slack: Read Messages ───┘                       │
                                                                        v
   Deliver <─ Save to Memory <─ Validate Output <─ Claude Code: Generate Standup
                                      │ (fail)
                                      v
                                Error Handler / Alert  (stops; surfaces a red run)
```

- **Orchestration:** N8N (`week4/workflows/standup-workflow.json`).
- **LLM:** Claude Code CLI via the `n8n-nodes-claude-code-cli` node (model: `sonnet`).
- **Memory:** N8N static workflow data (`$getWorkflowStaticData('global')`) holds the last standup +
  date; injected back into the prompt next run.
- **Trigger tool (L5 / MCP):** `run_standup_workflow` in `week4/mcp-config/standup-mcp-server.js`.

## Data sources

| Source  | What we pull                              | Shape used by the formatter            |
|---------|-------------------------------------------|----------------------------------------|
| GitHub  | Commits in the last 24h                   | `{ sha, commit: { message }, ... }`     |
| Redmine | Open issues assigned to me                | `{ issues: [{ id, status, subject }] }` |
| Slack   | Recent channel messages                   | `{ type: 'message', text }`             |

Each data-source node uses `onError: continueRegularOutput` so one failing source never kills the run —
the formatter degrades gracefully with `(no … )` fallbacks.

## The standup contract (enforced by the harness)

The generated standup **must** contain exactly these three sections, each as a markdown bold heading:

- **Yesterday** — what was actually done.
- **Today** — what to work on next.
- **Blockers** — anything blocked/waiting (or "Nothing to report").

A standup missing any section is **invalid** and must NOT be delivered. This contract is the single
source of truth for both the test suite and the in-workflow Validate Output node.

## Harness (Level 6 — backpressure)

The canonical logic lives in `week4/standup-lib/format-activity.js` (pure, testable) and is **mirrored**
into the N8N Code nodes — N8N Code nodes cannot `require` local files, so the module is the source of
truth and the node bodies must be kept in sync with it.

- **`formatActivity(items, today)`** — parse/dedupe/format GitHub+Redmine+Slack into the activity block.
- **`validateInput(items)`** — reject malformed source data.
- **`validateStandupOutput(text)`** — assert the three-section contract; this same logic runs in the
  N8N **Validate Output** node.

Feedback loops:
1. **Tests** — Vitest suite (`week4/standup-lib/format-activity.test.js`).
2. **CI gate** — `.github/workflows/week4-standup-ci.yml` runs the tests on every push/PR touching
   `week4/**` and blocks on failure.
3. **In-workflow gate** — Validate Output → Error Handler branch stops a bad standup from posting and
   surfaces a red execution log.

## Conventions for agents

- Keep `validateStandupOutput()` and the N8N Validate Output node body **identical** — if you change one,
  change the other and re-run the tests.
- Never weaken the three-section contract to make a test pass; fix the generator/prompt instead.
- Secrets live in N8N credentials, never in this repo. Do not hardcode tokens.
