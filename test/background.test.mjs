import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { extractFromBackground } from "./extract.mjs";

const { getRedirectTarget, makeDnrRule, importRules, _seedStorage } = extractFromBackground();

function deepEqual(actual, expected) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
}

describe("getRedirectTarget", () => {
  const rules = [
    { id: 1, source: "x.com", target: "xcancel.com", enabled: true },
    { id: 2, source: "twitter.com", target: "xcancel.com", enabled: false },
  ];

  it("redirects matching enabled rule", () => {
    assert.equal(getRedirectTarget("https://x.com/post/123", rules), "https://xcancel.com/post/123");
  });

  it("does not redirect disabled rules", () => {
    assert.equal(getRedirectTarget("https://twitter.com/post/123", rules), null);
  });

  it("returns null for non-matching domain", () => {
    assert.equal(getRedirectTarget("https://example.com", rules), null);
  });

  it("returns null for non-http protocols", () => {
    assert.equal(getRedirectTarget("ftp://x.com/file", rules), null);
  });

  it("returns null for malformed URLs", () => {
    assert.equal(getRedirectTarget("not-a-url", rules), null);
  });

  it("preserves path, query, and hash", () => {
    assert.equal(
      getRedirectTarget("https://x.com/path?q=1#hash", rules),
      "https://xcancel.com/path?q=1#hash"
    );
  });

  it("forces https protocol", () => {
    assert.equal(getRedirectTarget("http://x.com/page", rules), "https://xcancel.com/page");
  });

  it("redirects subdomain via suffix match", () => {
    assert.equal(getRedirectTarget("https://sub.x.com/post", rules), "https://xcancel.com/post");
  });

  it("does not match unrelated domain that ends with source", () => {
    assert.equal(getRedirectTarget("https://not-x.com/page", rules), null);
  });
});

describe("makeDnrRule", () => {
  it("creates correct DNR rule structure", () => {
    deepEqual(makeDnrRule(1, "x.com", "xcancel.com"), {
      id: 1,
      priority: 1,
      action: {
        type: "redirect",
        redirect: { transform: { host: "xcancel.com", scheme: "https" } },
      },
      condition: {
        requestDomains: ["x.com"],
        resourceTypes: ["main_frame"],
      },
    });
  });

  it("uses provided id", () => {
    assert.equal(makeDnrRule(42, "src.com", "dst.com").id, 42);
  });
});

describe("importRules", () => {
  describe("replace strategy", () => {
    beforeEach(() => {
      _seedStorage({
        enabled: true,
        rules: [
          { id: 1, source: "old.com", target: "old-target.com", enabled: true },
        ],
        nextRuleId: 2,
      });
    });

    it("replaces all rules and reassigns IDs from 1", async () => {
      const imported = [
        { source: "a.com", target: "b.com" },
        { source: "c.com", target: "d.com" },
      ];
      const rules = await importRules(imported, "replace");
      assert.equal(rules.length, 2);
      assert.equal(rules[0].id, 1);
      assert.equal(rules[0].source, "a.com");
      assert.equal(rules[1].id, 2);
      assert.equal(rules[1].source, "c.com");
    });

    it("defaults enabled to true", async () => {
      const rules = await importRules([{ source: "a.com", target: "b.com" }], "replace");
      assert.equal(rules[0].enabled, true);
    });

    it("respects enabled: false from import", async () => {
      const rules = await importRules(
        [{ source: "a.com", target: "b.com", enabled: false }],
        "replace"
      );
      assert.equal(rules[0].enabled, false);
    });

    it("clears existing rules", async () => {
      const rules = await importRules([], "replace");
      assert.equal(rules.length, 0);
    });
  });

  describe("skip strategy", () => {
    beforeEach(() => {
      _seedStorage({
        enabled: true,
        rules: [
          { id: 1, source: "existing.com", target: "old.com", enabled: true },
        ],
        nextRuleId: 2,
      });
    });

    it("skips rules with duplicate source domains", async () => {
      const imported = [
        { source: "existing.com", target: "new.com" },
        { source: "brand-new.com", target: "target.com" },
      ];
      const rules = await importRules(imported, "skipDuplicates");
      assert.equal(rules.length, 2);
      assert.equal(rules[0].source, "existing.com");
      assert.equal(rules[0].target, "old.com");
      assert.equal(rules[1].source, "brand-new.com");
      assert.equal(rules[1].id, 2);
    });

    it("assigns new IDs starting from nextRuleId", async () => {
      const imported = [{ source: "new.com", target: "target.com" }];
      const rules = await importRules(imported, "skipDuplicates");
      assert.equal(rules[1].id, 2);
    });

    it("preserves existing rules unchanged", async () => {
      await importRules([{ source: "new.com", target: "target.com" }], "skipDuplicates");
      const rules = await importRules([], "skipDuplicates");
      assert.equal(rules[0].source, "existing.com");
      assert.equal(rules[0].target, "old.com");
    });

    it("skips all when all sources exist", async () => {
      const imported = [{ source: "existing.com", target: "new.com" }];
      const rules = await importRules(imported, "skipDuplicates");
      assert.equal(rules.length, 1);
      assert.equal(rules[0].target, "old.com");
    });
  });
});
