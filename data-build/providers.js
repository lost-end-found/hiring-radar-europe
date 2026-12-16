// Fetch and normalise jobs from public job-board APIs.
// Every provider returns the same record shape (see normalise()).

const UA = 'hiring-radar-snapshot/0.1';

async function getJson(url, { retries = 3 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
    if (res.status === 404) return null;
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
    return res.json();
  }
}

const stripHtml = (html) =>
  (html || '')
    .replace(/<\s*(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();

const decodeEntities = (s) =>
  (s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

const REMOTE_RE = /\bremote\b|\banywhere\b|work from home/i;

function normalise(r) {
  const location = r.location || null;
  return {
    id: `${r.provider}:${r.companySlug}:${r.providerJobId}`,
    provider: r.provider,
    companySlug: r.companySlug,
    companyName: r.companyName || r.companySlug,
    title: (r.title || '').trim(),
    department: r.department || null,
    team: r.team || null,
    location,
    country: r.country || null,
    remote: r.remote ?? (location ? REMOTE_RE.test(location) : null),
    workplaceType: r.workplaceType || null,
    employmentType: r.employmentType || null,
    salaryMin: r.salaryMin ?? null,
    salaryMax: r.salaryMax ?? null,
    salaryCurrency: r.salaryCurrency || null,
    salaryInterval: r.salaryInterval || null,
    url: r.url,
    applyUrl: r.applyUrl || r.url,
    publishedAt: r.publishedAt || null,
    updatedAt: r.updatedAt || null,
    description: r.description ?? null,
  };
}

// ---- Greenhouse: https://boards-api.greenhouse.io/v1/boards/{slug}/jobs
async function greenhouse(slug, { withDescription }) {
  const q = withDescription ? '?content=true' : '';
  const d = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs${q}`);
  if (!d?.jobs) return null;
  return d.jobs.map((j) => {
    const wp = (j.metadata || []).find((m) => /workplace/i.test(m.name || ''));
    return normalise({
      provider: 'greenhouse',
      companySlug: slug,
      companyName: j.company_name,
      providerJobId: j.id,
      title: j.title,
      department: j.departments?.[0]?.name,
      location: j.location?.name,
      workplaceType: typeof wp?.value === 'string' ? wp.value : null,
      url: j.absolute_url,
      publishedAt: j.first_published,
      updatedAt: j.updated_at,
      description: withDescription ? stripHtml(decodeEntities(j.content)) : undefined,
    });
  });
}

// ---- Lever: https://api.lever.co/v0/postings/{slug}?mode=json (EU: api.eu.lever.co)
async function lever(slug, { withDescription }) {
  let d = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  if (!Array.isArray(d) || d.length === 0) {
    const eu = await getJson(`https://api.eu.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
    if (Array.isArray(eu) && eu.length) d = eu;
  }
  if (!Array.isArray(d)) return null;
  return d.map((j) =>
    normalise({
      provider: 'lever',
      companySlug: slug,
      providerJobId: j.id,
      title: j.text,
      department: j.categories?.department,
      team: j.categories?.team,
      location: j.categories?.location || j.categories?.allLocations?.join(' / '),
      country: j.country || null,
      workplaceType: j.workplaceType || null,
      remote: j.workplaceType ? j.workplaceType === 'remote' : undefined,
      employmentType: j.categories?.commitment,
      salaryMin: j.salaryRange?.min,
      salaryMax: j.salaryRange?.max,
      salaryCurrency: j.salaryRange?.currency,
      salaryInterval: j.salaryRange?.interval,
      url: j.hostedUrl,
      applyUrl: j.applyUrl,
      publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      description: withDescription ? j.descriptionPlain || stripHtml(j.description) : undefined,
    }),
  );
}

// ---- Ashby: https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true
async function ashby(slug, { withDescription }) {
  const d = await getJson(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  );
  if (!d?.jobs) return null;
  return d.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const sal = (j.compensation?.summaryComponents || []).find((c) => c.compensationType === 'Salary');
      return normalise({
        provider: 'ashby',
        companySlug: slug,
        providerJobId: j.id,
        title: j.title,
        department: j.department,
        team: j.team,
        location: j.location,
        country: j.address?.postalAddress?.addressCountry || null,
        remote: j.isRemote ?? undefined,
        workplaceType: j.workplaceType,
        employmentType: j.employmentType,
        salaryMin: sal?.minValue,
        salaryMax: sal?.maxValue,
        salaryCurrency: sal?.currencyCode,
        salaryInterval: sal?.interval,
        url: j.jobUrl,
        applyUrl: j.applyUrl,
        publishedAt: j.publishedAt,
        description: withDescription ? j.descriptionPlain || stripHtml(j.descriptionHtml) : undefined,
      });
    });
}

// ---- Workable: https://apply.workable.com/api/v1/widget/accounts/{slug}
async function workable(slug, { withDescription }) {
  const q = withDescription ? '?details=true' : '';
  const d = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}${q}`);
  if (!d?.jobs) return null;
  return d.jobs.map((j) => {
    const loc = j.locations?.[0] || {};
    const location = [j.city || loc.city, j.state || loc.region, j.country || loc.country].filter(Boolean).join(', ');
    return normalise({
      provider: 'workable',
      companySlug: slug,
      companyName: d.name,
      providerJobId: j.shortcode,
      title: j.title,
      department: j.department,
      location: location || null,
      country: j.country || loc.country || null,
      remote: j.telecommuting ?? undefined,
      employmentType: j.employment_type,
      url: j.url || j.shortlink,
      applyUrl: j.application_url,
      publishedAt: j.published_on ? new Date(j.published_on).toISOString() : null,
      description: withDescription ? stripHtml(j.description) : undefined,
    });
  });
}

// ---- SmartRecruiters: https://api.smartrecruiters.com/v1/companies/{slug}/postings
async function smartrecruiters(slug, { withDescription, maxJobsPerCompany }) {
  const out = [];
  for (let offset = 0; ; offset += 100) {
    const d = await getJson(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=100&offset=${offset}`,
    );
    if (!d?.content) return out.length ? out : null;
    for (const j of d.content) {
      const loc = j.location || {};
      let description;
      if (withDescription) {
        const full = await getJson(
          `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings/${j.id}`,
        );
        const s = full?.jobAd?.sections || {};
        description = stripHtml(
          [s.companyDescription, s.jobDescription, s.qualifications, s.additionalInformation]
            .map((x) => x?.text)
            .filter(Boolean)
            .join('\n'),
        );
      }
      out.push(
        normalise({
          provider: 'smartrecruiters',
          companySlug: slug,
          companyName: j.company?.name,
          providerJobId: j.id,
          title: j.name,
          department: j.department?.label || j.function?.label,
          location: loc.fullLocation || [loc.city, loc.country?.toUpperCase()].filter(Boolean).join(', '),
          country: loc.country ? loc.country.toUpperCase() : null,
          remote: loc.remote ?? undefined,
          workplaceType: loc.remote ? 'Remote' : loc.hybrid ? 'Hybrid' : 'On-site',
          employmentType: j.typeOfEmployment?.label,
          url: `https://jobs.smartrecruiters.com/${slug}/${j.id}`,
          publishedAt: j.releasedDate,
          description,
        }),
      );
      if (maxJobsPerCompany && out.length >= maxJobsPerCompany) return out;
    }
    if (offset + 100 >= d.totalFound) return out;
  }
}

export const PROVIDERS = { greenhouse, lever, ashby, workable, smartrecruiters };

// Detect the provider from a careers-board URL, e.g. https://boards.greenhouse.io/airbnb
export function parseBoardUrl(input) {
  const s = input.trim();
  const rules = [
    ['greenhouse', /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([\w-]+)/i],
    ['lever', /jobs(?:\.eu)?\.lever\.co\/([\w.-]+)/i],
    ['ashby', /jobs\.ashbyhq\.com\/([\w.%-]+)/i],
    ['workable', /apply\.workable\.com\/([\w-]+)/i],
    ['smartrecruiters', /(?:jobs|careers)\.smartrecruiters\.com\/([\w-]+)/i],
  ];
  for (const [provider, re] of rules) {
    const hit = s.match(re);
    if (hit) return { provider, slug: decodeURIComponent(hit[1]) };
  }
  const plain = s.match(/^(greenhouse|lever|ashby|workable|smartrecruiters):(.+)$/i);
  if (plain) return { provider: plain[1].toLowerCase(), slug: plain[2].trim() };
  return null;
}
