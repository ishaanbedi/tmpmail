import { test } from "node:test";
import assert from "node:assert/strict";
import { domainForHost, normalizeAddress, parseDomains } from "../worker/lib.ts";

const domains = parseDomains(" tmpmail.lol, Example.com ");

test("parses the domain list", () => {
  assert.deepEqual(domains, ["tmpmail.lol", "example.com"]);
});

test("picks the domain matching the site hostname", () => {
  assert.equal(domainForHost("tmpmail.lol", domains), "tmpmail.lol");
  assert.equal(domainForHost("mail.example.com", domains), "example.com");
  assert.equal(domainForHost("localhost", domains), "tmpmail.lol");
  assert.equal(domainForHost("notexample.com", domains), "tmpmail.lol");
});

test("normalises addresses on any configured domain", () => {
  assert.equal(normalizeAddress("Bob", domains), "bob@tmpmail.lol");
  assert.equal(normalizeAddress("bob", domains, "example.com"), "bob@example.com");
  assert.equal(normalizeAddress("bob@EXAMPLE.com", domains), "bob@example.com");
  assert.equal(normalizeAddress("bob@other.dev", domains), null);
  assert.equal(normalizeAddress("%E0%A4%A", domains), null);
});
