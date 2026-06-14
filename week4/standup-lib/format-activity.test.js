import { describe, expect, it } from "vitest";
import {
  REQUIRED_SECTIONS,
  formatActivity,
  validateInput,
  validateStandupOutput,
} from "./format-activity.js";

const TODAY = "2026-06-12";

describe("formatActivity", () => {
  it("parses a GitHub commit into '<sha7>: <first line>'", () => {
    const out = formatActivity(
      [{ sha: "abcdef1234567890", commit: { message: "fix: handle null\n\nbody" } }],
      TODAY,
    );
    expect(out).toContain("- abcdef1: fix: handle null");
    // only the first line of the message is used
    expect(out).not.toContain("body");
  });

  it("parses Redmine issues into '#id [status] subject'", () => {
    const out = formatActivity(
      [{ issues: [{ id: 42, status: { name: "In Progress" }, subject: "Wire up CI" }] }],
      TODAY,
    );
    expect(out).toContain("- #42 [In Progress] Wire up CI");
  });

  it("defaults Redmine status to 'open' when missing", () => {
    const out = formatActivity([{ issues: [{ id: 7, subject: "No status" }] }], TODAY);
    expect(out).toContain("- #7 [open] No status");
  });

  it("strips tags, collapses whitespace, and truncates Slack messages to 200 chars", () => {
    const long = "x".repeat(300);
    const out = formatActivity(
      [{ type: "message", text: `<@U123> hello   world ${long}` }],
      TODAY,
    );
    const line = out.split("\n").find((l) => l.includes("hello world"));
    expect(line).toBeDefined();
    expect(line).not.toContain("<@U123>");
    // "- " prefix (2) + 200 chars of content
    expect(line.length).toBe(2 + 200);
  });

  it("dedupes repeated commits", () => {
    const items = [
      { sha: "aaaaaaa0", commit: { message: "dup" } },
      { sha: "aaaaaaa0", commit: { message: "dup" } },
    ];
    const out = formatActivity(items, TODAY);
    const occurrences = out.split("\n").filter((l) => l === "- aaaaaaa: dup").length;
    expect(occurrences).toBe(1);
  });

  it("emits fallback bullets when a source has no data", () => {
    const out = formatActivity([], TODAY);
    expect(out).toContain("- (no commits in last 24h)");
    expect(out).toContain("- (no open issues assigned)");
    expect(out).toContain("- (no messages found)");
  });

  it("throws on non-array input", () => {
    expect(() => formatActivity(null, TODAY)).toThrow(TypeError);
  });
});

describe("validateInput (input gate)", () => {
  it("accepts a well-formed array with a recognizable item", () => {
    const res = validateInput([{ sha: "abc1234", commit: { message: "ok" } }]);
    expect(res.valid).toBe(true);
    expect(res.errors).toHaveLength(0);
  });

  it("rejects non-array input", () => {
    const res = validateInput("not an array");
    expect(res.valid).toBe(false);
    expect(res.errors).toContain("input is not an array");
  });

  it("rejects an empty array", () => {
    const res = validateInput([]);
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toMatch(/empty/);
  });

  it("rejects input with no recognizable source items", () => {
    const res = validateInput([{ foo: "bar" }, { random: 1 }]);
    expect(res.valid).toBe(false);
    expect(res.errors).toContain("no recognizable GitHub/Redmine/Slack items in input");
  });
});

describe("validateStandupOutput (output gate — the contract)", () => {
  const validStandup = [
    "**Yesterday**",
    "- shipped #42",
    "**Today**",
    "- start CI",
    "**Blockers**",
    "- Nothing to report",
  ].join("\n");

  it("accepts a standup with all three required sections", () => {
    const res = validateStandupOutput(validStandup);
    expect(res.valid).toBe(true);
    expect(res.missing).toHaveLength(0);
  });

  it("accepts markdown '##' headings too", () => {
    const res = validateStandupOutput("## Yesterday\n## Today\n## Blockers\n- x");
    expect(res.valid).toBe(true);
  });

  it("rejects a standup missing the Blockers section", () => {
    const noBlockers = "**Yesterday**\n- a\n**Today**\n- b";
    const res = validateStandupOutput(noBlockers);
    expect(res.valid).toBe(false);
    expect(res.missing).toContain("Blockers");
  });

  it("rejects empty / non-string output", () => {
    expect(validateStandupOutput("").valid).toBe(false);
    expect(validateStandupOutput("   ").valid).toBe(false);
    expect(validateStandupOutput(null).valid).toBe(false);
    expect(validateStandupOutput(null).missing).toEqual(REQUIRED_SECTIONS);
  });

  it("reports every missing section", () => {
    const res = validateStandupOutput("just some prose with no headings");
    expect(res.missing).toEqual(["Yesterday", "Today", "Blockers"]);
  });
});
