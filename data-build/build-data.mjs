// Builds data/jobs.json: a snapshot of European job openings from companies' public job-board APIs.
// Run: node data-build/build-data.mjs   (needs network access to the job-board APIs)
import { writeFileSync, mkdirSync } from 'node:fs';
import { PROVIDERS } from './providers.js';

const COMPANIES = [
  ['greenhouse', 'monzo', 'Fintech'], ['greenhouse', 'gocardless', 'Fintech'], ['greenhouse', 'intercom', 'Software'],
  ['greenhouse', 'datadog', 'Software'], ['greenhouse', 'stripe', 'Fintech'], ['greenhouse', 'n26', 'Fintech'],
  ['greenhouse', 'contentful', 'Software'], ['greenhouse', 'gitlab', 'Software'], ['greenhouse', 'deliveroo', 'Consumer'],
  ['greenhouse', 'typeform', 'Software'], ['greenhouse', 'hellofresh', 'Consumer'], ['greenhouse', 'tide', 'Fintech'],
  ['greenhouse', 'sumup', 'Fintech'], ['greenhouse', 'trustpilot', 'Software'], ['greenhouse', 'celonis', 'Software'],
  ['greenhouse', 'adyen', 'Fintech'], ['greenhouse', 'elastic', 'Software'], ['greenhouse', 'mongodb', 'Software'],
  ['lever', 'palantir', 'Software'], ['lever', 'swile', 'Fintech'],
  ['ashby', 'ramp', 'Fintech'], ['ashby', 'elevenlabs', 'AI'], ['ashby', 'synthesia', 'AI'], ['ashby', 'multiverse', 'Education'],
  ['ashby', 'lovable', 'AI'], ['ashby', 'granola', 'AI'], ['ashby', 'linear', 'Software'], ['ashby', 'incident', 'Software'],
  ['ashby', 'supabase', 'Software'], ['ashby', 'deepl', 'AI'], ['ashby', 'helsing', 'AI'], ['ashby', 'photoroom', 'AI'],
  ['ashby', 'attio', 'Software'], ['ashby', 'wayve', 'AI'], ['greenhouse', 'duolingo', 'Education'], ['ashby', 'posthog', 'Software'],
];

const COUNTRIES = [
  ['United Kingdom', /london|\buk\b|united kingdom|england|scotland|edinburgh|manchester|cambridge|bristol|leeds|glasgow/i],
  ['Ireland', /ireland|dublin/i], ['Germany', /germany|berlin|munich|münchen|hamburg|frankfurt|cologne/i],
  ['France', /france|paris|lyon/i], ['Netherlands', /netherlands|amsterdam|rotterdam/i], ['Spain', /spain|madrid|barcelona/i],
  ['Portugal', /portugal|lisbon|porto/i], ['Sweden', /sweden|stockholm/i], ['Denmark', /denmark|copenhagen/i],
  ['Poland', /poland|warsaw|krakow|kraków/i], ['Switzerland', /switzerland|zurich|zürich|geneva/i], ['Italy', /italy|milan|rome/i],
  ['Austria', /austria|vienna/i], ['Belgium', /belgium|brussels/i], ['Finland', /finland|helsinki/i], ['Norway', /norway|oslo/i],
  ['Czechia', /czech|prague/i], ['Estonia', /estonia|tallinn/i], ['Lithuania', /lithuania|vilnius/i], ['Bulgaria', /bulgaria|sofia/i],
  ['Europe (remote)', /europe|emea/i],
];

// Display names, where a job board's own name is a slug or has stray spaces.
const NAMES = { wayve: 'Wayve', elevenlabs: 'ElevenLabs', lovable: 'Lovable', granola: 'Granola', linear: 'Linear', incident: 'incident.io',
  supabase: 'Supabase', deepl: 'DeepL', helsing: 'Helsing', photoroom: 'Photoroom', attio: 'Attio', multiverse: 'Multiverse',
  synthesia: 'Synthesia', ramp: 'Ramp', posthog: 'PostHog', palantir: 'Palantir', swile: 'Swile', tide: 'Tide', intercom: 'Intercom (Fin)' };

// Greenhouse lists teams on a separate endpoint: map job id -> top-level team name.
async function greenhouseTeams(slug) {
  const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${slug}/departments`);
  if (!res.ok) return new Map();
  const { departments = [] } = await res.json();
  const byId = new Map(departments.map((d) => [d.id, d]));
  const map = new Map();
  for (const d of departments) {
    for (const j of d.jobs || []) map.set(String(j.id), d.name);
  }
  return map;
}

function countryOf(location) {
  for (const [name, re] of COUNTRIES) if (re.test(location || '')) return name;
  return null;
}

const jobs = [];
const companies = [];
for (const [provider, slug, sector] of COMPANIES) {
  try {
    const list = (await PROVIDERS[provider](slug, { withDescription: false, maxJobsPerCompany: 1000 })) || [];
    const eu = list.filter((j) => countryOf(j.location));
    if (!eu.length) continue;
    const name = NAMES[slug] || String(list[0].companyName || slug).trim();
    const teams = provider === 'greenhouse' ? await greenhouseTeams(slug) : new Map();
    companies.push({ id: slug, name, sector, provider, openings: eu.length });
    for (const j of eu) {
      jobs.push({
        id: j.id,
        company: slug,
        title: j.title,
        department: j.department || j.team || teams.get(String(j.id).split(':').pop()) || null,
        location: j.location,
        country: countryOf(j.location),
        remote: !!j.remote || /remote/i.test(j.workplaceType || ''),
        url: j.url,
        posted: (j.publishedAt || j.updatedAt || '').slice(0, 10) || null,
      });
    }
    console.log(slug, eu.length);
  } catch (e) {
    console.log(slug, 'skipped:', e.message);
  }
  await new Promise((r) => setTimeout(r, 400));
}
companies.sort((a, b) => b.openings - a.openings);
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
const payload = JSON.stringify({ snapshot: new Date().toISOString().slice(0, 10), companies, jobs });
writeFileSync(new URL('../data/jobs.js', import.meta.url), '// Generated by data-build/build-data.mjs. Do not edit.\nexport default ' + payload + ';\n');
writeFileSync(new URL('../data/jobs.json', import.meta.url), payload);
console.log('companies', companies.length, 'jobs', jobs.length);
