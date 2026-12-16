// Hiring Radar Europe page script.
// One page object (App.page) holds the data and every operation. The page's own form and
// buttons call the same methods the assistant calls, so both follow one set of rules.
import DATA from "./data/jobs.js";

const SHORTLIST_KEY = "hiring-radar.shortlist.v1";
const MAX_RESULTS = 50;
const SHORTLIST_MAX = 30;

const COMPANY_BY_ID = new Map(DATA.companies.map((c) => [c.id, c]));
const JOB_BY_ID = new Map(DATA.jobs.map((j) => [j.id, j]));
const SECTORS = [...new Set(DATA.companies.map((c) => c.sector))].sort();
const COUNTRIES = [...new Set(DATA.jobs.map((j) => j.country))].sort();

function words(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/i)
    .filter(Boolean);
}

function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function jobView(job) {
  const company = COMPANY_BY_ID.get(job.company);
  return {
    id: job.id,
    title: job.title,
    company: company ? company.name : job.company,
    companyId: job.company,
    sector: company ? company.sector : null,
    department: job.department,
    location: job.location,
    country: job.country,
    remote: job.remote,
    posted: job.posted,
    url: job.url,
  };
}

function countBy(list, key, top) {
  const counts = new Map();
  for (const item of list) {
    const k = typeof key === "function" ? key(item) : item[key];
    if (!k) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, top)
    .map(([name, count]) => ({ name, count }));
}

function filterJobs(f) {
  const terms = words(f.query);
  return DATA.jobs.filter((j) => {
    if (f.country && j.country !== f.country) return false;
    if (f.company && j.company !== f.company) return false;
    if (f.remote && !j.remote) return false;
    if (f.sector && COMPANY_BY_ID.get(j.company)?.sector !== f.sector) return false;
    if (f.postedSince && (!j.posted || j.posted < f.postedSince)) return false;
    if (!terms.length) return true;
    const hay = `${j.title} ${j.department || ""}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

class Page {
  constructor(storage) {
    this.storage = storage;
    this.version = 0;
    this.filters = { query: "", country: "", sector: "", company: "", remote: false };
    this.results = null;
    this.shortlist = this.loadShortlist();
    this.listeners = new Set();
  }

  // ----- Data the agents and the page share -----

  companyIds() {
    return DATA.companies.map((c) => c.id);
  }

  sectors() {
    return SECTORS.slice();
  }

  countries() {
    return COUNTRIES.slice();
  }

  /** Plain JSON copy of what the page shows. */
  getState() {
    return {
      snapshotDate: DATA.snapshot,
      snapshotDateLabel: formatDate(DATA.snapshot),
      today: todayIso(),
      todayLabel: formatDate(todayIso()),
      totalOpenRoles: DATA.jobs.length,
      sectors: this.sectors(),
      countries: this.countries(),
      companies: DATA.companies.map((c) => ({ id: c.id, name: c.name, sector: c.sector, openRolesInEurope: c.openings })),
      searchForm: { ...this.filters },
      searchResultsShown: this.results ? { total: this.results.total, shown: this.results.jobs.length } : null,
      shortlist: this.shortlist.map((id) => (JOB_BY_ID.has(id) ? jobView(JOB_BY_ID.get(id)) : { id, closed: true })),
      shortlistVersion: this.version,
      aboutTheData: this.aboutText(),
    };
  }

  aboutText() {
    const el = globalThis.document && globalThis.document.getElementById("about-text");
    return el ? el.textContent.trim() : "";
  }

  // ----- Reads -----

  validateFilters(args = {}) {
    const f = {
      query: String(args.query || "").trim().slice(0, 80),
      country: args.country || "",
      sector: args.sector || "",
      company: args.company || "",
      remote: !!args.remote,
      postedSince: args.postedSince || "",
    };
    if (f.country && !COUNTRIES.includes(f.country)) {
      return { ok: false, reason: `No roles in "${f.country}". Countries with roles: ${COUNTRIES.join(", ")}.`, field: "country" };
    }
    if (f.sector && !SECTORS.includes(f.sector)) {
      return { ok: false, reason: `Unknown sector "${f.sector}". Sectors: ${SECTORS.join(", ")}.`, field: "sector" };
    }
    if (f.company && !COMPANY_BY_ID.has(f.company)) {
      return { ok: false, reason: `Unknown company "${f.company}".`, field: "company" };
    }
    if (f.postedSince && !/^\d{4}-\d{2}-\d{2}$/.test(f.postedSince)) {
      return { ok: false, reason: "postedSince must be a date like 2026-12-01.", field: "postedSince" };
    }
    return { ok: true, filters: f };
  }

  /** Find roles. Changes nothing on the page. */
  searchJobs(args = {}) {
    const check = this.validateFilters(args);
    if (!check.ok) return check;
    const f = check.filters;
    const limit = Math.min(Math.max(Number(args.limit) || 20, 1), MAX_RESULTS);
    const matches = filterJobs(f);
    // Roles whose title holds every keyword first, then newest first, then by company.
    const terms = words(f.query);
    const inTitle = (j) => (terms.length && terms.every((t) => j.title.toLowerCase().includes(t)) ? 1 : 0);
    matches.sort((a, b) => inTitle(b) - inTitle(a) || String(b.posted || "").localeCompare(String(a.posted || "")) || a.company.localeCompare(b.company));
    return {
      ok: true,
      filters: f,
      total: matches.length,
      byCompany: countBy(matches, (j) => COMPANY_BY_ID.get(j.company)?.name, 10),
      jobs: matches.slice(0, limit).map(jobView),
      snapshotDate: DATA.snapshot,
    };
  }

  /** One company's open roles in Europe, by team and country. */
  companyProfile(companyId) {
    const company = COMPANY_BY_ID.get(companyId);
    if (!company) return { ok: false, reason: `Unknown company "${companyId}".`, field: "company" };
    const jobs = DATA.jobs.filter((j) => j.company === companyId);
    const newest = jobs.slice().sort((a, b) => String(b.posted || "").localeCompare(String(a.posted || "")));
    return {
      ok: true,
      company: { id: company.id, name: company.name, sector: company.sector, jobBoard: company.provider },
      openRolesInEurope: jobs.length,
      remoteRoles: jobs.filter((j) => j.remote).length,
      byTeam: countBy(jobs, "department", 12),
      byCountry: countBy(jobs, "country", 12),
      newestRoles: newest.slice(0, 15).map(jobView),
      snapshotDate: DATA.snapshot,
    };
  }

  /** Counts of open roles grouped by company, team, country or sector. */
  hiringStats(args = {}) {
    const groupBy = args.groupBy || "company";
    if (!["company", "team", "country", "sector"].includes(groupBy)) {
      return { ok: false, reason: "groupBy must be company, team, country or sector.", field: "groupBy" };
    }
    const found = this.searchJobs({ ...args, limit: 1 });
    if (!found.ok) return found;
    const f = found.filters;
    const matches = filterJobs(f);
    const key = {
      company: (j) => COMPANY_BY_ID.get(j.company)?.name,
      team: (j) => j.department,
      country: (j) => j.country,
      sector: (j) => COMPANY_BY_ID.get(j.company)?.sector,
    }[groupBy];
    return { ok: true, filters: f, groupBy, total: matches.length, groups: countBy(matches, key, 15), snapshotDate: DATA.snapshot };
  }

  // ----- Writes (the visitor can undo them on the page) -----

  /** Fill the search form and show the results on the page. */
  showSearch(args = {}) {
    const found = this.searchJobs({ ...args, limit: MAX_RESULTS });
    if (!found.ok) return found;
    const { postedSince, ...form } = found.filters;
    this.filters = form;
    this.results = found;
    this.emit();
    return { ok: true, total: found.total, shown: found.jobs.length };
  }

  saveJob(jobId) {
    if (!JOB_BY_ID.has(jobId)) return { ok: false, reason: `No open role with id "${jobId}".`, field: "jobId" };
    if (this.shortlist.includes(jobId)) return { ok: true, alreadySaved: true, shortlist: this.getState().shortlist, shortlistVersion: this.version };
    if (this.shortlist.length >= SHORTLIST_MAX) return { ok: false, reason: `The shortlist holds up to ${SHORTLIST_MAX} roles. Remove one first.`, field: "jobId" };
    this.shortlist.push(jobId);
    this.version++;
    this.persist();
    this.emit();
    return { ok: true, saved: jobView(JOB_BY_ID.get(jobId)), shortlist: this.getState().shortlist, shortlistVersion: this.version };
  }

  removeJob(jobId) {
    if (!this.shortlist.includes(jobId)) return { ok: false, reason: `Role "${jobId}" is not on the shortlist.`, field: "jobId" };
    this.shortlist = this.shortlist.filter((id) => id !== jobId);
    this.version++;
    this.persist();
    this.emit();
    return { ok: true, shortlist: this.getState().shortlist, shortlistVersion: this.version };
  }

  // ----- Storage and rendering hooks -----

  loadShortlist() {
    try {
      const list = JSON.parse((this.storage && this.storage.getItem(SHORTLIST_KEY)) || "[]");
      return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, SHORTLIST_MAX) : [];
    } catch {
      return [];
    }
  }

  persist() {
    try {
      this.storage && this.storage.setItem(SHORTLIST_KEY, JSON.stringify(this.shortlist));
    } catch {
      // Storage blocked: the shortlist lasts for this visit only.
    }
  }

  onChange(fn) {
    this.listeners.add(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }
}

function safeStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export class App {
  static page = new Page(safeStorage());
}

// ----- Rendering (only when there is a page) -----

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

function jobItem(job, button) {
  const meta = [job.company, job.location, job.department, job.remote ? "Remote" : null, job.posted ? `Posted ${job.posted}` : null]
    .filter(Boolean)
    .join(" · ");
  return el(
    "li",
    { class: "job" },
    el("div", { class: "job-main" }, el("a", { href: job.url, target: "_blank", rel: "noopener", text: job.title }), el("div", { class: "meta", text: meta })),
    button
  );
}

function render(page) {
  const doc = globalThis.document;
  const byId = (id) => doc.getElementById(id);
  byId("job-count").textContent = DATA.jobs.length.toLocaleString("en-GB");
  byId("company-count").textContent = String(DATA.companies.length);
  byId("snapshot-date").textContent = formatDate(DATA.snapshot) || DATA.snapshot;

  // Form mirrors the page state, so the assistant's search shows in the form too.
  byId("q").value = page.filters.query;
  byId("country").value = page.filters.country;
  byId("sector").value = page.filters.sector;
  byId("company").value = page.filters.company;
  byId("remote").checked = page.filters.remote;

  const results = byId("results");
  results.replaceChildren();
  if (page.results) {
    const r = page.results;
    byId("result-summary").textContent = r.total
      ? `${r.total.toLocaleString("en-GB")} roles match${r.total > r.jobs.length ? `, showing the newest ${r.jobs.length}` : ""}.`
      : "No roles match. Try fewer keywords or another country.";
    for (const job of r.jobs) {
      const saved = page.shortlist.includes(job.id);
      const btn = el("button", { type: "button", class: "save", text: saved ? "Saved" : "Save" });
      btn.disabled = saved;
      btn.addEventListener("click", () => page.saveJob(job.id));
      results.append(jobItem(job, btn));
    }
  } else {
    byId("result-summary").textContent = "";
  }

  const list = byId("shortlist-items");
  list.replaceChildren();
  byId("shortlist-empty").hidden = page.shortlist.length > 0;
  for (const id of page.shortlist) {
    const job = JOB_BY_ID.get(id);
    const btn = el("button", { type: "button", class: "remove", text: "Remove" });
    btn.addEventListener("click", () => page.removeJob(id));
    list.append(job ? jobItem(jobView(job), btn) : el("li", { class: "job", text: "This role has closed." }, btn));
  }
}

function setupPage() {
  const doc = globalThis.document;
  if (!doc || !doc.getElementById("search-form")) return;
  const page = App.page;
  const fill = (id, values, label = (v) => v) => {
    const select = doc.getElementById(id);
    for (const v of values) select.append(el("option", { value: typeof v === "string" ? v : v.id, text: label(v) }));
  };
  fill("country", COUNTRIES);
  fill("sector", SECTORS);
  fill("company", DATA.companies.slice().sort((a, b) => a.name.localeCompare(b.name)), (c) => c.name);

  const rows = doc.getElementById("company-rows");
  for (const c of DATA.companies) {
    const teams = page
      .companyProfile(c.id)
      .byTeam.slice(0, 3)
      .map((t) => `${t.name} (${t.count})`)
      .join(", ");
    rows.append(el("tr", {}, el("td", { text: c.name }), el("td", { text: c.sector }), el("td", { class: "num", text: String(c.openings) }), el("td", { text: teams || "-" })));
  }

  doc.getElementById("search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    page.showSearch({
      query: doc.getElementById("q").value,
      country: doc.getElementById("country").value,
      sector: doc.getElementById("sector").value,
      company: doc.getElementById("company").value,
      remote: doc.getElementById("remote").checked,
    });
  });

  page.onChange(render);
  render(page);
}

setupPage();
