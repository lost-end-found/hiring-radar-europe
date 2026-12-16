// The actions Hiring Radar shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// Every shared action is a read of public job-board data that the page itself shows, so
// each is open to every site ("*"). Nothing a visitor did here, such as their shortlist,
// is shared.
import { App } from "../script.js";

const page = App.page;

/** The same filter fields as site-actions.js, so the network's instructions fit both. */
const FILTERS = {
  query: { type: "string", maxLength: 80, description: "Words that must all appear in the role title or team. Leave out for any role." },
  country: { type: "string", enum: page.countries(), description: "Country of the role. Leave out for any country." },
  sector: { type: "string", enum: page.sectors(), description: "Company sector. Leave out for any sector." },
  company: { type: "string", enum: page.companyIds(), description: "Company id from website_get_site_state. Leave out for any company." },
  remote: { type: "boolean", description: "True for remote roles only." },
  postedSince: { type: "string", format: "date", description: "Only roles posted on or after this date, as YYYY-MM-DD." },
};

class BridgeActions {
  /** Public data only: every site may read it. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.read("search_jobs", "Find open roles in the snapshot by keywords, country, sector, company, remote and posting date. Returns the total, counts by company and up to `limit` roles, newest first, with apply links.", {
      ...FILTERS,
      limit: { type: "integer", minimum: 1, maximum: 50, description: "How many roles to return, 1 to 50. Default 20." },
    }, [], (args) => page.searchJobs(args)));
    actions.register(BridgeActions.read("company_profile", "One company's open roles in Europe: total, remote count, counts by team and by country, and its 15 newest roles with apply links.", {
      company: { ...FILTERS.company, description: "Company id from website_get_site_state." },
    }, ["company"], (args) => page.companyProfile(args.company)));
    actions.register(BridgeActions.read("hiring_stats", "Count open roles that match the filters, grouped by company, team, country or sector (top 15 groups).", {
      groupBy: { type: "string", enum: ["company", "team", "country", "sector"], description: "How to group the counts." },
      ...FILTERS,
    }, ["groupBy"], (args) => page.hiringStats(args)));
  }

  static read(name, description, properties, required, execute) {
    return {
      name,
      description: `${description} Changes nothing.`,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required, properties },
      execute,
    };
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: "Read the snapshot date, today's date, the companies (id, name, sector, open roles in Europe), and the sectors and countries with roles. Changes nothing. Call it first when you need company ids or dates.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.readState,
    };
  }

  static readState() {
    const state = page.getState();
    // Leave out what belongs to this site's own visitor.
    delete state.shortlist;
    delete state.shortlistVersion;
    delete state.searchForm;
    delete state.searchResultsShown;
    state.siteLink = new URL("../", import.meta.url).href;
    return state;
  }
}

export const registerActions = BridgeActions.registerActions;
