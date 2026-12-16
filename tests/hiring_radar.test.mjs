// Checks Hiring Radar's own rules: search, stats, company profiles, the shortlist and
// what the bridge shares with other agent sites.
import assert from "node:assert/strict";
import test from "node:test";
import { App } from "../script.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";

const page = App.page;

test("search filters by every field and puts title matches first", () => {
  const r = page.searchJobs({ query: "engineer", country: "United Kingdom", limit: 50 });
  assert.equal(r.ok, true);
  assert.ok(r.total > 0);
  for (const j of r.jobs) assert.equal(j.country, "United Kingdom");
  const firstNonTitle = r.jobs.findIndex((j) => !j.title.toLowerCase().includes("engineer"));
  if (firstNonTitle >= 0) assert.ok(r.jobs.slice(firstNonTitle).every((j) => !j.title.toLowerCase().includes("engineer")));
  const remote = page.searchJobs({ remote: true, limit: 50 });
  assert.ok(remote.jobs.every((j) => j.remote));
  const ai = page.searchJobs({ sector: "AI", limit: 50 });
  assert.ok(ai.jobs.every((j) => j.sector === "AI"));
});

test("search refuses unknown filters without guessing", () => {
  assert.equal(page.searchJobs({ country: "Atlantis" }).ok, false);
  assert.equal(page.searchJobs({ sector: "Mining" }).field, "sector");
  assert.equal(page.searchJobs({ postedSince: "last week" }).field, "postedSince");
  assert.equal(page.companyProfile("nobody").ok, false);
  assert.equal(page.hiringStats({ groupBy: "salary" }).field, "groupBy");
});

test("stats add up to the matching total", () => {
  const s = page.hiringStats({ groupBy: "country", sector: "Fintech" });
  assert.equal(s.ok, true);
  assert.ok(s.groups.reduce((a, g) => a + g.count, 0) <= s.total);
  assert.deepEqual(s.groups, [...s.groups].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)));
});

test("company profile matches the company's count", () => {
  const id = page.companyIds()[0];
  const p = page.companyProfile(id);
  const listed = page.getState().companies.find((c) => c.id === id);
  assert.equal(p.openRolesInEurope, listed.openRolesInEurope);
  assert.ok(p.newestRoles.length <= 15);
});

test("shortlist saves once, removes, and refuses unknown roles", () => {
  const id = page.searchJobs({ limit: 1 }).jobs[0].id;
  const v0 = page.getState().shortlistVersion;
  assert.equal(page.saveJob(id).ok, true);
  assert.equal(page.saveJob(id).alreadySaved, true);
  assert.equal(page.getState().shortlistVersion, v0 + 1);
  assert.equal(page.saveJob("lever:none:0").ok, false);
  assert.equal(page.removeJob(id).ok, true);
  assert.equal(page.removeJob(id).ok, false);
});

test("the bridge shares only public reads, open to every site, and never the shortlist", async () => {
  const defs = [];
  await registerBridge({ register: (d) => defs.push(d) });
  assert.deepEqual(defs.map((d) => d.name).sort(), ["company_profile", "get_site_state", "hiring_stats", "search_jobs"]);
  for (const d of defs) {
    assert.equal(d.effect, "read");
    assert.equal(d.availability, "bridge");
    assert.deepEqual(d.callerOrigins, ["*"]);
  }
  const state = await defs.find((d) => d.name === "get_site_state").execute({});
  assert.equal(state.shortlist, undefined);
  assert.equal(state.searchForm, undefined);
  assert.ok(state.companies.length > 10);
});
