import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractFromPopup } from "./extract.mjs";

const { cleanDomain, isValidDomain, validateImportedRules } = extractFromPopup();

function deepEqual(actual, expected) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
}

describe("cleanDomain", () => {
  it("strips https://", () => {
    assert.equal(cleanDomain("https://example.com"), "example.com");
  });

  it("strips http://", () => {
    assert.equal(cleanDomain("http://example.com"), "example.com");
  });

  it("strips www.", () => {
    assert.equal(cleanDomain("www.example.com"), "example.com");
  });

  it("strips trailing path", () => {
    assert.equal(cleanDomain("example.com/some/path"), "example.com");
  });

  it("strips port", () => {
    assert.equal(cleanDomain("example.com:8080"), "example.com");
  });

  it("lowercases input", () => {
    assert.equal(cleanDomain("Example.COM"), "example.com");
  });

  it("trims whitespace", () => {
    assert.equal(cleanDomain("  example.com  "), "example.com");
  });

  it("handles combined transformations", () => {
    assert.equal(cleanDomain("  HTTPS://WWW.Example.COM:443/path  "), "example.com");
  });
});

describe("isValidDomain", () => {
  it("accepts valid domain", () => {
    assert.equal(isValidDomain("example.com"), true);
  });

  it("accepts subdomain", () => {
    assert.equal(isValidDomain("sub.example.com"), true);
  });

  it("accepts hyphenated labels", () => {
    assert.equal(isValidDomain("my-site.example.com"), true);
  });

  it("rejects empty string", () => {
    assert.equal(isValidDomain(""), false);
  });

  it("rejects null", () => {
    assert.equal(isValidDomain(null), false);
  });

  it("rejects undefined", () => {
    assert.equal(isValidDomain(undefined), false);
  });

  it("rejects single label", () => {
    assert.equal(isValidDomain("localhost"), false);
  });

  it("accepts leading hyphen (per implementation)", () => {
    assert.equal(isValidDomain("-example.com"), true);
  });

  it("rejects domain over 253 chars", () => {
    assert.equal(isValidDomain("a".repeat(250) + ".com"), false);
  });
});

describe("validateImportedRules", () => {
  it("returns empty array for non-array input", () => {
    deepEqual(validateImportedRules(null), []);
    deepEqual(validateImportedRules(undefined), []);
    deepEqual(validateImportedRules("string"), []);
    deepEqual(validateImportedRules(42), []);
  });

  it("filters entries missing source or target", () => {
    const rules = [
      { source: "a.com", target: "b.com" },
      { target: "b.com" },
      { source: "c.com" },
      {},
    ];
    deepEqual(validateImportedRules(rules), [
      { source: "a.com", target: "b.com", enabled: true },
    ]);
  });

  it("filters entries with non-string source or target", () => {
    const rules = [
      { source: 123, target: "b.com" },
      { source: "a.com", target: null },
    ];
    deepEqual(validateImportedRules(rules), []);
  });

  it("normalizes domains via cleanDomain", () => {
    const rules = [{ source: "https://WWW.X.com/path", target: "HTTP://Y.COM:8080" }];
    deepEqual(validateImportedRules(rules), [
      { source: "x.com", target: "y.com", enabled: true },
    ]);
  });

  it("filters self-referencing rules", () => {
    const rules = [{ source: "x.com", target: "x.com" }];
    deepEqual(validateImportedRules(rules), []);
  });

  it("filters rules with invalid domains after normalization", () => {
    const rules = [
      { source: "localhost", target: "example.com" },
      { source: "valid.com", target: "localhost" },
    ];
    deepEqual(validateImportedRules(rules), []);
  });

  it("defaults enabled to true", () => {
    const rules = [{ source: "a.com", target: "b.com" }];
    deepEqual(validateImportedRules(rules), [
      { source: "a.com", target: "b.com", enabled: true },
    ]);
  });

  it("preserves enabled: false when explicitly set", () => {
    const rules = [{ source: "a.com", target: "b.com", enabled: false }];
    deepEqual(validateImportedRules(rules), [
      { source: "a.com", target: "b.com", enabled: false },
    ]);
  });

  it("handles mixed valid and invalid entries", () => {
    const rules = [
      { source: "a.com", target: "b.com" },
      null,
      { source: "c.com", target: "c.com" },
      { source: "d.com", target: "e.com", enabled: false },
      {},
    ];
    deepEqual(validateImportedRules(rules), [
      { source: "a.com", target: "b.com", enabled: true },
      { source: "d.com", target: "e.com", enabled: false },
    ]);
  });
});
