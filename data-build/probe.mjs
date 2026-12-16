import { PROVIDERS } from '/mnt/project-files/ventures/careers-jobs-feed/src/providers.js';
const cands = {
  greenhouse: ['monzo','gocardless','intercom','cloudflare','datadog','stripe','n26','contentful','gitlab','deliveroo','wise','revolut','checkout','skyscanner','typeform','hellofresh','getyourguide','tide','oaknorth','zopa','paddle','onfido','truelayer','depop','farfetch','improbable','bumble','duolingo','mollie','sumup','trustpilot','babbel','celonis','personio','adyen','spotify','elastic','mongodb','snyk','unity3d'],
  lever: ['palantir','plaid','canva','octopusenergy','hopper','mistral','pennylane','qonto','alan','swile','backmarket'],
  ashby: ['ramp','elevenlabs','synthesia','posthog','cleo','multiverse','lovable','granola','linear','incident','supabase','deepl','helsing','pigment','photoroom','attio','causal','tessl','wayve','polyai'],
};
const out=[];
for (const [p, slugs] of Object.entries(cands)) for (const slug of slugs) {
  try { const jobs = await PROVIDERS[p](slug, { withDescription:false, maxJobsPerCompany: 500 }); 
    if (jobs && jobs.length) { const eu = jobs.filter(j => /london|uk|united kingdom|england|scotland|ireland|dublin|berlin|germany|paris|france|amsterdam|netherlands|madrid|spain|barcelona|lisbon|portugal|stockholm|sweden|copenhagen|denmark|munich|warsaw|poland|europe|emea|zurich|switzerland|milan|italy|vienna|austria|brussels|belgium|helsinki|finland|oslo|norway|prague|tallinn|edinburgh|manchester|cambridge|bristol/i.test(j.location||'')); out.push({p,slug,name:jobs[0].companyName,n:jobs.length,eu:eu.length}); console.log(p,slug,jobs.length,eu.length); } else console.log(p,slug,'none'); }
  catch(e){ console.log(p,slug,'ERR',e.message); }
  await new Promise(r=>setTimeout(r,300));
}
import('fs').then(fs=>fs.writeFileSync('probe.json', JSON.stringify(out,null,1)));
