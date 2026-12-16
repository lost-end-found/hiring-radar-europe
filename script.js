// Hiring Radar Europe page script.
// One page object (App.page) holds the data and every operation. The page's own form and
// buttons call the same methods the assistant calls, so both follow one set of rules.
import DATA from "./data/jobs.js";

const SHORTLIST_KEY = "hiring-radar.shortlist.v1";
const MAX_RESULTS = 50;
const PAGE_SIZE = 25;
const SHORTLIST_MAX = 30;

const COMPANY_BY_ID = new Map(DATA.companies.map((c) => [c.id, c]));
const JOB_BY_ID = new Map(DATA.jobs.map((j) => [j.id, j]));
const SECTORS = [...new Set(DATA.companies.map((c) => c.sector))].sort();
const COUNTRIES = [...new Set(DATA.jobs.map((j) => j.country))].sort();
const REMOTE_COUNT = DATA.jobs.filter((j) => j.remote).length;
const MAX_COMPANY_OPENINGS = Math.max(1, ...DATA.companies.map((c) => c.openings));
const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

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

function formatShortDate(iso) {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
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
    const company = COMPANY_BY_ID.get(j.company);
    if (f.country && j.country !== f.country) return false;
    if (f.company && j.company !== f.company) return false;
    if (f.remote && !j.remote) return false;
    if (f.sector && company?.sector !== f.sector) return false;
    if (f.postedSince && (!j.posted || j.posted < f.postedSince)) return false;
    if (!terms.length) return true;
    const hay = `${j.title} ${j.department || ""} ${j.location || ""} ${company ? company.name : j.company}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

function sortMatchedJobs(list, query, mode = "relevance") {
  const copy = list.slice();
  const terms = words(query);
  const inTitle = (j) => (terms.length && terms.every((t) => j.title.toLowerCase().includes(t)) ? 1 : 0);
  const companyName = (j) => COMPANY_BY_ID.get(j.company)?.name || j.company;

  if (mode === "newest") {
    copy.sort((a, b) => String(b.posted || "").localeCompare(String(a.posted || "")) || COLLATOR.compare(companyName(a), companyName(b)));
  } else if (mode === "company") {
    copy.sort((a, b) => COLLATOR.compare(companyName(a), companyName(b)) || COLLATOR.compare(a.title, b.title));
  } else if (mode === "title") {
    copy.sort((a, b) => COLLATOR.compare(a.title, b.title) || COLLATOR.compare(companyName(a), companyName(b)));
  } else {
    // Roles whose title holds every keyword first, then newest first, then by company.
    copy.sort((a, b) => inTitle(b) - inTitle(a) || String(b.posted || "").localeCompare(String(a.posted || "")) || a.company.localeCompare(b.company));
  }
  return copy;
}

function checkStorageWritable(storage) {
  if (!storage) return false;
  try {
    const probe = "__hr_storage_probe__";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

class Page {
  constructor(storage) {
    this.storage = storage;
    this.storageAvailable = checkStorageWritable(storage);
    this.version = 0;
    this.filters = { query: "", country: "", sector: "", company: "", remote: false };
    this.postedSince = "";
    this.sortBy = "relevance";
    this.allMatches = [];
    this.visibleCount = PAGE_SIZE;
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
    const matches = sortMatchedJobs(filterJobs(f), f.query, "relevance");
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

  /** Fill the search form and show the matching roles on the page. */
  showSearch(args = {}) {
    const check = this.validateFilters(args);
    if (!check.ok) return check;
    const f = check.filters;
    const { postedSince, ...form } = f;
    this.filters = form;
    this.postedSince = postedSince;
    this.allMatches = sortMatchedJobs(filterJobs(f), f.query, this.sortBy);
    this.visibleCount = Math.min(PAGE_SIZE, this.allMatches.length);
    this.results = {
      ok: true,
      filters: f,
      total: this.allMatches.length,
      byCompany: countBy(this.allMatches, (j) => COMPANY_BY_ID.get(j.company)?.name, 10),
      jobs: this.allMatches.slice(0, this.visibleCount).map(jobView),
      snapshotDate: DATA.snapshot,
    };
    this.emit();
    return { ok: true, total: this.results.total, shown: this.results.jobs.length };
  }

  /** Reveal the next batch of matched roles on the page. */
  showMore() {
    if (!this.results || this.visibleCount >= this.allMatches.length) return;
    this.visibleCount = Math.min(this.visibleCount + PAGE_SIZE, this.allMatches.length);
    this.results = {
      ...this.results,
      jobs: this.allMatches.slice(0, this.visibleCount).map(jobView),
    };
    this.emit();
  }

  /** Change the display order of the currently shown search results. */
  setSort(mode) {
    if (!["relevance", "newest", "company", "title"].includes(mode)) return;
    this.sortBy = mode;
    if (this.results) {
      this.allMatches = sortMatchedJobs(this.allMatches, this.filters.query, this.sortBy);
      this.results = {
        ...this.results,
        jobs: this.allMatches.slice(0, this.visibleCount).map(jobView),
      };
      this.emit();
    }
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

  clearShortlist() {
    if (!this.shortlist.length) return;
    this.shortlist = [];
    this.version++;
    this.persist();
    this.emit();
  }

  syncShortlistFromStorage() {
    const next = this.loadShortlist();
    if (JSON.stringify(next) === JSON.stringify(this.shortlist)) return;
    this.shortlist = next;
    this.version++;
    this.emit();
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
      if (this.storage) {
        this.storage.setItem(SHORTLIST_KEY, JSON.stringify(this.shortlist));
        this.storageAvailable = true;
      }
    } catch {
      this.storageAvailable = false;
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
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, String(v));
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

function jobItem(job, button) {
  const link = el(
    "a",
    { class: "job-title-link", href: job.url, target: "_blank", rel: "noopener noreferrer" },
    job.title,
    el("span", { class: "ext-cue", "aria-hidden": "true", text: "↗" }),
    el("span", { class: "visually-hidden", text: " (opens on company job board in a new tab)" })
  );

  const metaParts = [
    el("span", { class: "job-company", text: job.company }),
    job.location ? el("span", { class: "job-location", text: job.location }) : null,
    job.department ? el("span", { class: "job-dept", text: job.department }) : null,
    job.remote ? el("span", { class: "job-badge-remote", text: "Remote" }) : null,
    job.posted ? el("time", { class: "job-date", datetime: job.posted, text: formatShortDate(job.posted) || job.posted }) : null,
  ];

  return el(
    "li",
    { class: "job" },
    el("div", { class: "job-main" }, link, el("div", { class: "job-meta" }, ...metaParts)),
    el("div", { class: "job-actions" }, button)
  );
}

function activeFilterEntries(page) {
  const entries = [];
  if (page.filters.query) {
    entries.push({ key: "query", label: `Keywords: "${page.filters.query}"` });
  }
  if (page.filters.country) {
    entries.push({ key: "country", label: `Country: ${page.filters.country}` });
  }
  if (page.filters.sector) {
    entries.push({ key: "sector", label: `Sector: ${page.filters.sector}` });
  }
  if (page.filters.company) {
    const name = COMPANY_BY_ID.get(page.filters.company)?.name || page.filters.company;
    entries.push({ key: "company", label: `Company: ${name}` });
  }
  if (page.filters.remote) {
    entries.push({ key: "remote", label: "Remote only" });
  }
  if (page.postedSince) {
    entries.push({ key: "postedSince", label: `Posted since ${formatShortDate(page.postedSince) || page.postedSince}` });
  }
  return entries;
}

function currentFilterArgs(page, overrides = {}) {
  return {
    query: page.filters.query,
    country: page.filters.country,
    sector: page.filters.sector,
    company: page.filters.company,
    remote: page.filters.remote,
    postedSince: page.postedSince,
    ...overrides,
  };
}

function render(page) {
  const doc = globalThis.document;
  const byId = (id) => doc.getElementById(id);

  byId("job-count").textContent = DATA.jobs.length.toLocaleString("en-GB");
  byId("company-count").textContent = String(DATA.companies.length);
  byId("country-count").textContent = String(COUNTRIES.length);
  byId("remote-count").textContent = REMOTE_COUNT.toLocaleString("en-GB");
  const snapEl = byId("snapshot-date");
  snapEl.textContent = formatDate(DATA.snapshot) || DATA.snapshot;
  snapEl.setAttribute("datetime", DATA.snapshot);

  // Form mirrors the page state, so the assistant's search shows in the form too. Only a new
  // search does this: saving a role must leave filter edits the visitor has not run yet alone.
  const form = byId("search-form");
  const searched = page.results ? page.results.filters : null;
  if (form.mirroredSearch !== searched) {
    form.mirroredSearch = searched;
    byId("q").value = page.filters.query;
    byId("country").value = page.filters.country;
    byId("sector").value = page.filters.sector;
    byId("company").value = page.filters.company;
    byId("remote").checked = page.filters.remote;
    byId("since").value = page.postedSince || "";
    byId("save-feedback").textContent = "";
  }
  byId("sort").value = page.sortBy;

  // Rebuilding the lists below drops keyboard focus; note where it was to put it back.
  const focused = doc.activeElement;
  const focusedSave = focused && focused.matches?.(".save") ? focused.dataset.id : null;
  const shortlistButtons = [...byId("shortlist-items").querySelectorAll("button")];
  const focusedRemove = shortlistButtons.indexOf(focused);

  // Active filter chips & Clear button
  const active = activeFilterEntries(page);
  byId("clear-filters").hidden = active.length === 0;
  const chipsWrap = byId("active-filters");
  chipsWrap.replaceChildren();
  chipsWrap.hidden = active.length === 0;
  for (const item of active) {
    const chip = el(
      "button",
      { type: "button", class: "filter-chip", "aria-label": `Remove filter: ${item.label}` },
      el("span", { text: item.label }),
      el("span", { class: "filter-chip-x", "aria-hidden": "true", text: "×" })
    );
    chip.addEventListener("click", () => {
      const clearVal = item.key === "remote" ? false : "";
      page.showSearch(currentFilterArgs(page, { [item.key]: clearVal }));
    });
    chipsWrap.append(chip);
  }

  // Search results & pagination
  const results = byId("results");
  results.replaceChildren();
  const loadMoreWrap = byId("load-more-wrap");
  const loadMoreBtn = byId("load-more");

  if (page.results) {
    const r = page.results;
    const hasFilters = active.length > 0;
    if (r.total > 0) {
      const noun = r.total === 1 ? "role" : "roles";
      const prefix = hasFilters ? `${r.total.toLocaleString("en-GB")} matching ${noun}` : `${r.total.toLocaleString("en-GB")} open ${noun}`;
      byId("result-summary").textContent = r.total > r.jobs.length
        ? `${prefix} — showing ${r.jobs.length.toLocaleString("en-GB")} of ${r.total.toLocaleString("en-GB")}.`
        : `${prefix}.`;

      for (const job of r.jobs) {
        const saved = page.shortlist.includes(job.id);
        const btn = el("button", {
          type: "button",
          class: "save",
          "aria-pressed": saved ? "true" : "false",
          "aria-label": saved ? `Saved ${job.title} at ${job.company}. Click to remove` : `Save ${job.title} at ${job.company}`,
          "data-id": job.id,
          text: saved ? "Saved ✓" : "Save",
        });
        btn.addEventListener("click", () => {
          const done = page.shortlist.includes(job.id) ? page.removeJob(job.id) : page.saveJob(job.id);
          byId("save-feedback").textContent = done.ok ? "" : done.reason;
        });
        results.append(jobItem(job, btn));
      }

      const remaining = r.total - r.jobs.length;
      loadMoreWrap.hidden = remaining <= 0;
      if (remaining > 0) {
        const nextBatch = Math.min(PAGE_SIZE, remaining);
        loadMoreBtn.textContent = `Show ${nextBatch} more roles (${remaining.toLocaleString("en-GB")} remaining)`;
      }
    } else {
      byId("result-summary").textContent = "0 roles match.";
      loadMoreWrap.hidden = true;
      const resetBtn = el("button", { type: "button", class: "btn-outline btn-sm", text: "Reset all filters" });
      resetBtn.addEventListener("click", () => page.showSearch({}));
      results.append(
        el(
          "li",
          { class: "empty-state" },
          el("p", { text: "No open roles match these filters. Try broadening your keywords, switching countries, or clearing a filter." }),
          resetBtn
        )
      );
    }
  } else {
    byId("result-summary").textContent = "";
    loadMoreWrap.hidden = true;
  }

  // Shortlist rail & nav badge
  const savedCount = page.shortlist.length;
  byId("shortlist-count").textContent = `${savedCount} / ${SHORTLIST_MAX}`;
  const navCount = byId("nav-shortlist-count");
  navCount.textContent = String(savedCount);
  navCount.setAttribute("data-nonzero", savedCount > 0 ? "true" : "false");

  byId("shortlist-empty").hidden = savedCount > 0;
  byId("shortlist-actions").hidden = savedCount === 0;
  byId("shortlist-storage-note").hidden = page.storageAvailable || typeof window === "undefined";

  const list = byId("shortlist-items");
  list.replaceChildren();
  for (const id of page.shortlist) {
    const job = JOB_BY_ID.get(id);
    if (job) {
      const view = jobView(job);
      const btn = el("button", {
        type: "button",
        class: "remove",
        "aria-label": `Remove ${view.title} at ${view.company} from shortlist`,
        text: "Remove",
      });
      btn.addEventListener("click", () => page.removeJob(id));
      list.append(jobItem(view, btn));
    } else {
      const btn = el("button", {
        type: "button",
        class: "remove",
        "aria-label": `Remove closed role ${id} from shortlist`,
        text: "Remove",
      });
      btn.addEventListener("click", () => page.removeJob(id));
      list.append(
        el(
          "li",
          { class: "job" },
          el("div", { class: "job-main" }, el("span", { class: "muted", text: "This role has closed since it was saved." })),
          el("div", { class: "job-actions" }, btn)
        )
      );
    }
  }

  if (focusedSave) results.querySelector(`.save[data-id="${CSS.escape(focusedSave)}"]`)?.focus({ preventScroll: true });
  if (focusedRemove >= 0) {
    const remaining = list.querySelectorAll("button");
    (remaining[Math.min(focusedRemove, remaining.length - 1)] || byId("shortlist-h")).focus({ preventScroll: true });
  }
}

function setupCompaniesTable(doc, page) {
  const rowsBody = doc.getElementById("company-rows");
  const table = doc.getElementById("companies-table");
  const status = doc.getElementById("companies-status");
  const sectorBar = doc.getElementById("company-sectors");

  const companyRows = [];
  for (const c of DATA.companies) {
    const teams = page
      .companyProfile(c.id)
      .byTeam.slice(0, 3)
      .map((t) => `${t.name} (${t.count})`)
      .join(", ");

    const nameBtn = el("button", {
      type: "button",
      class: "company-filter-btn",
      text: c.name,
      "aria-label": `Filter open roles by ${c.name} (${c.openings} open roles)`,
    });
    nameBtn.addEventListener("click", () => {
      page.showSearch({ company: c.id });
      const searchSection = doc.getElementById("search");
      if (typeof searchSection.scrollIntoView === "function") {
        searchSection.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });

    const pct = Math.max(4, Math.round((c.openings / MAX_COMPANY_OPENINGS) * 100));
    const fill = el("span", { class: "openings-bar-fill" });
    fill.style.width = `${pct}%`;

    const tr = el(
      "tr",
      { "data-sector": c.sector },
      el("th", { scope: "row", "data-value": c.name }, nameBtn),
      el("td", { "data-value": c.sector }, el("span", { class: "sector-tag", text: c.sector })),
      el(
        "td",
        { class: "num", "data-value": String(c.openings) },
        el(
          "span",
          { class: "openings-cell" },
          el("span", { class: "openings-bar-track", "aria-hidden": "true" }, fill),
          el("span", { class: "openings-num", text: c.openings.toLocaleString("en-GB") })
        )
      ),
      el("td", { class: "teams-cell", text: teams || "-" })
    );
    companyRows.push(tr);
    rowsBody.append(tr);
  }

  // Sector filter pills
  let activeSector = "";
  const sectorButtons = [];
  const sectorList = [
    { value: "", label: `All (${DATA.companies.length})` },
    ...SECTORS.map((s) => ({ value: s, label: `${s} (${DATA.companies.filter((c) => c.sector === s).length})` })),
  ];
  for (const item of sectorList) {
    const pill = el("button", {
      type: "button",
      class: "sector-pill",
      "aria-pressed": item.value === "" ? "true" : "false",
      text: item.label,
    });
    pill.addEventListener("click", () => {
      activeSector = item.value;
      for (const b of sectorButtons) b.btn.setAttribute("aria-pressed", b.value === activeSector ? "true" : "false");
      let shown = 0;
      for (const tr of companyRows) {
        const match = !activeSector || tr.getAttribute("data-sector") === activeSector;
        tr.hidden = !match;
        if (match) shown++;
      }
      status.textContent = activeSector ? `Showing ${shown} ${activeSector} companies.` : `Showing all ${shown} companies.`;
    });
    sectorButtons.push({ value: item.value, btn: pill });
    sectorBar.append(pill);
  }

  // Sortable table headers using invoker commands with click fallback (browser only)
  if (typeof window === "undefined" || !table.tHead) return;

  function sortBy(button) {
    const th = button.closest("th");
    if (!th) return;
    const isNum = th.dataset.type === "number";
    const current = th.getAttribute("aria-sort");
    const direction = current === "ascending" ? "descending" : current === "descending" ? "ascending" : isNum ? "descending" : "ascending";

    for (const header of table.tHead.rows[0].cells) header.removeAttribute("aria-sort");
    th.setAttribute("aria-sort", direction);

    const index = th.cellIndex;
    const factor = direction === "ascending" ? 1 : -1;
    const rows = [...rowsBody.rows];
    const readValue = (row) => row.cells[index].dataset.value ?? row.cells[index].textContent.trim();
    rows.sort((a, b) => factor * (isNum ? Number(readValue(a)) - Number(readValue(b)) : COLLATOR.compare(readValue(a), readValue(b))));

    for (const row of rows) {
      if (typeof rowsBody.moveBefore === "function") rowsBody.moveBefore(row, null);
      else rowsBody.append(row);
    }
    const visibleCount = rows.filter((r) => !r.hidden).length;
    status.textContent = `Sorted by ${button.textContent.trim()}, ${direction}, ${visibleCount} companies.`;
  }

  table.addEventListener("command", (event) => {
    if (event.command === "--sort") sortBy(event.source);
  });

  if (typeof HTMLButtonElement === "undefined" || !("commandForElement" in HTMLButtonElement.prototype)) {
    for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
      button.addEventListener("click", () => sortBy(button));
    }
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
  fill("company", DATA.companies.slice().sort((a, b) => a.name.localeCompare(b.name)), (c) => `${c.name} (${c.openings})`);

  setupCompaniesTable(doc, page);

  const runFormSearch = () => {
    page.showSearch({
      query: doc.getElementById("q").value,
      country: doc.getElementById("country").value,
      sector: doc.getElementById("sector").value,
      company: doc.getElementById("company").value,
      remote: doc.getElementById("remote").checked,
      postedSince: doc.getElementById("since").value,
    });
  };

  doc.getElementById("search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runFormSearch();
  });

  // Live-update when dropdown filters or remote toggle change (in-page only, no navigation).
  for (const id of ["country", "sector", "company", "remote", "since"]) {
    doc.getElementById(id).addEventListener("change", runFormSearch);
  }

  doc.getElementById("sort").addEventListener("change", (e) => {
    page.setSort(e.target.value);
  });

  doc.getElementById("clear-filters").addEventListener("click", () => {
    page.showSearch({});
  });

  doc.getElementById("load-more").addEventListener("click", () => {
    page.showMore();
  });

  doc.getElementById("clear-shortlist").addEventListener("click", () => {
    page.clearShortlist();
  });

  doc.getElementById("copy-shortlist").addEventListener("click", async () => {
    const statusEl = doc.getElementById("copy-status");
    const lines = page.getState().shortlist
      .filter((j) => !j.closed && j.url)
      .map((j) => `${j.title} — ${j.company} (${j.location || j.country}): ${j.url}`);
    if (!lines.length) return;
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      statusEl.textContent = `Copied ${lines.length} ${lines.length === 1 ? "link" : "links"}.`;
    } catch {
      statusEl.textContent = "Clipboard access unavailable in this browser.";
    }
    setTimeout(() => {
      if (statusEl.textContent) statusEl.textContent = "";
    }, 3000);
  });

  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key === SHORTLIST_KEY) page.syncShortlistFromStorage();
    });
  }

  page.onChange(render);
  // Show open roles immediately on first load so visitors never face an empty search box.
  page.showSearch({});
}

setupPage();
