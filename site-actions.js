// Registers Hiring Radar's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a method of the page object, so the assistant and the page's own
// form follow one set of rules.
import { App } from "./script.js";

/** JSON Schema fragments shared by the search-style actions. */
const FILTERS = {
  query: {
    type: "string",
    maxLength: 80,
    description: "Words that must all appear in the role title, team, location or company, such as \"data engineer\" or \"London\". Leave out for any role.",
  },
  country: {
    type: "string",
    enum: App.page.countries(),
    description: "Country of the role. Leave out for any country.",
  },
  sector: {
    type: "string",
    enum: App.page.sectors(),
    description: "Company sector. Leave out for any sector.",
  },
  company: {
    type: "string",
    enum: App.page.companyIds(),
    description: "Company id from website_get_site_state. Leave out for any company.",
  },
  remote: {
    type: "boolean",
    description: "True for remote roles only.",
  },
  postedSince: {
    type: "string",
    format: "date",
    description: "Only roles posted on or after this date, as YYYY-MM-DD. Work it out from today in website_get_site_state.",
  },
};

class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.searchJobsAction());
    actions.register(SiteActions.companyProfileAction());
    actions.register(SiteActions.hiringStatsAction());
    actions.register(SiteActions.showSearchAction());
    actions.register(SiteActions.saveJobAction());
    actions.register(SiteActions.removeJobAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: "Read the snapshot date, today's date, the companies (id, name, sector, open roles in Europe), the sectors and countries with roles, the search form, the visitor's shortlist with its version, and the page's note about the data. Call it first in each turn that needs company ids, dates or the shortlist: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static searchJobsAction() {
    return {
      name: "search_jobs",
      description: "Find open roles in the snapshot by keywords, country, sector, company, remote and posting date. Returns the total, counts by company and up to `limit` roles, newest first, each with id, title, company, team, location, posted date and the company's own apply link. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ...FILTERS,
          limit: { type: "integer", minimum: 1, maximum: 50, description: "How many roles to return, 1 to 50. Default 20." },
        },
      },
      execute: (args) => App.page.searchJobs(args),
    };
  }

  static companyProfileAction() {
    return {
      name: "company_profile",
      description: "One company's open roles in Europe: total, remote count, counts by team and by country, and its 15 newest roles with apply links. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["company"],
        properties: { company: { ...FILTERS.company, description: "Company id from website_get_site_state." } },
      },
      execute: (args) => App.page.companyProfile(args.company),
    };
  }

  static hiringStatsAction() {
    return {
      name: "hiring_stats",
      description: "Count open roles that match the filters, grouped by company, team, country or sector (top 15 groups). Use it to compare who is hiring most. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["groupBy"],
        properties: {
          groupBy: { type: "string", enum: ["company", "team", "country", "sector"], description: "How to group the counts." },
          ...FILTERS,
        },
      },
      execute: (args) => App.page.hiringStats(args),
    };
  }

  static showSearchAction() {
    return {
      name: "show_search",
      description: "Fill the page's search form with these filters and show the matching roles on the page, replacing what the search panel shows. Call it only when the visitor asks to see results on the page. Returns the total and how many are shown.",
      // Replaces a results panel the visitor can search again: undoable on the page.
      effect: "write",
      inputSchema: { type: "object", additionalProperties: false, properties: { ...FILTERS } },
      execute: (args) => App.page.showSearch(args),
    };
  }

  static saveJobAction() {
    return {
      name: "save_job",
      description: "Add one role to the visitor's shortlist on this page, with a role id from website_search_jobs or website_company_profile. Call it only when the visitor asks to save a role. Returns the shortlist and its new version, or ok false with a reason. The visitor can remove it on the page.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["jobId"],
        properties: { jobId: { type: "string", minLength: 3, maxLength: 120, description: "Role id from a search or company profile result." } },
      },
      execute: (args) => App.page.saveJob(args.jobId),
    };
  }

  static removeJobAction() {
    return {
      name: "remove_job",
      description: "Remove one role from the visitor's shortlist, with a role id from the shortlist in website_get_site_state. Call it only when the visitor asks. Returns the shortlist and its new version, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["jobId"],
        properties: { jobId: { type: "string", minLength: 3, maxLength: 120, description: "Role id from the shortlist." } },
      },
      execute: (args) => App.page.removeJob(args.jobId),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
