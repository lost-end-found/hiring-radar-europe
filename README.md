# Hiring Radar Europe

An open agentic website that answers one question for people, and for other agents: **who is hiring in European tech?**

It holds a snapshot of 2,132 open roles at 36 European tech companies, taken straight from their own public job boards. Visitors can search it on the page or ask its assistant in plain words. Other agentic websites can call its agent network too, and get the same answers from their own chats.

![The assistant on the page](docs/assistant.png)

## What it does

- **Ask in plain words.** "Which companies are hiring data engineers in London?" "Compare hiring at Monzo, N26 and Tide." "Which AI companies are hiring most in Germany?"
- **Two agents.** A front agent finds roles and manages the shortlist. A market analyst agent compares hiring by company, team, country or sector and profiles one company. The front agent hands comparisons to the analyst.
- **Grounded answers only.** Every fact comes from the site's own functions. The agents don't invent roles or counts, always give the snapshot date, and say plainly what the site can't do (apply, contact recruiters, salaries).
- **Acts on the page.** The assistant can run a search on the page and save or remove roles in the visitor's shortlist, the same functions the page's own buttons use.
- **Callable by other agentic sites.** Its four reads (site state, search, company profile, hiring stats) are shared through the action bridge with every site, because they return only public data. The visitor's shortlist is never shared.
- **Works without the assistant.** The search, shortlist and company table work with no key and no model.

![Search on the page](docs/search.png)

## How it meets the Open Agentic Web spec

| Spec requirement | Where |
| --- | --- |
| Public network definition (`.json`) | [`hiring_radar.network.json`](hiring_radar.network.json), built from [`hiring_radar.hocon`](hiring_radar.hocon) |
| Site manifest and discovery | [`agent-manifest.json`](agent-manifest.json), [`.well-known/nsdeploy.json`](.well-known/nsdeploy.json), [`agent-mcp.json`](agent-mcp.json) |
| Runtime that runs the network in the browser | [`runtime/`](runtime/), mounted by [`site.js`](site.js) |
| Interface for people | The page and its assistant panel |
| Interface for other agents | [`bridge/`](bridge/): other sites run `https://<host>/hiring_radar` and get the shared reads |
| Optional LLM and key settings | The assistant's AI model settings panel (bring your own key) |

Live site: https://lost-end-found.github.io/hiring-radar-europe/

Network URL for other agentic sites: `https://lost-end-found.github.io/hiring-radar-europe/hiring_radar`.

## Run it locally

Needs Node.js 22 or newer.

```sh
node scripts/serve_site.mjs . --port 8080
```

Open http://127.0.0.1:8080/. Open **AI model settings** in the assistant, connect a provider (Otari or OpenRouter, or paste a key with a low spending limit), and ask a question.

## Tests

```sh
node --test "tests/*.test.mjs"
```

16 tests: the network validates, every action matches the manifest, the write actions change the shortlist and refuse unknown roles, the bridge shares only public reads, and the page's search, stats and profile rules hold. The tests drive the real runtime with a scripted model, so they need no key.

## Refresh the data

```sh
node data-build/build-data.mjs
node <agentify-website skill>/scripts/build_network.mjs hiring_radar.hocon --manifest agent-manifest.json
```

The build reads each company's public job-board API (Greenhouse, Lever, Ashby) and keeps roles located in Europe. No scraping, no logins.

## Host it

Any static host. Serve the public files (`agent-manifest.json`, `hiring_radar.network.json`, `links.json`, `.well-known/`, `bridge/`, `runtime/`) with `Access-Control-Allow-Origin: *` so other sites' runtimes can load them.

## Limits

- The data is a snapshot. A role may have closed since the snapshot date, which the page and the agents always show.
- The model runs in the visitor's browser on the visitor's own key, through a provider that allows browser calls.
- Shortlist changes run without a dialog, because the visitor can undo them on the page.

## Built with

Built with Claude (Anthropic) as the coding agent, on the Cognizant AI Lab agentic-web runtime and agentify-website skill. See [NOTICE](NOTICE) for licences.
