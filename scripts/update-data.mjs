import { load } from 'cheerio';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const output = new URL('../public/data/reference.json', import.meta.url);
const previous = await readFile(output, 'utf8').then(JSON.parse).catch(() => ({ regions: [], coins: {} }));
const data = { ...previous, generatedAt: new Date().toISOString(), errors: [] };
const now = () => new Date().toISOString();
const clean = value => value.replace(/\s+/g, ' ').trim();
async function get(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'ore-browser-miner/1.0 (public reference data)', ...options.headers } });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
  return response;
}

export function parseOfgem(html, date = new Date()) {
  const $ = load(html);
  for (const table of $('table').toArray()) {
    const headers = $(table).find('thead tr').first().children('th,td').toArray();
    const row = $(table).find('tbody tr').toArray().find(tr => /^Electricity\b/i.test(clean($(tr).children().first().text())));
    if (!row) continue;
    for (let i = 1; i < headers.length; i++) {
      const period = clean($(headers[i]).text()).match(/(\d{1,2}) ([A-Za-z]+) to (\d{1,2}) ([A-Za-z]+) (20\d{2})/);
      if (!period) continue;
      const start = Date.parse(`${period[2]} ${period[1]}, ${period[5]} 00:00:00 GMT`);
      const end = Date.parse(`${period[4]} ${period[3]}, ${period[5]} 23:59:59 GMT`);
      if (date.getTime() < start || date.getTime() > end) continue;
      const match = clean($(row).children().eq(i).text()).match(/([\d.]+) pence per kWh/i);
      if (match) return { country: 'GB', state: '', rate: Number(match[1]) / 100, currency: 'GBP', period: period[0], sourceName: 'Ofgem · GB average, Direct Debit', sourceUrl: 'https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges', note: 'Great Britain average unit rate. Regional and supplier tariffs vary. Excludes existing standing charges; Northern Ireland is not covered.', checkedAt: now() };
    }
  }
  throw new Error('No Ofgem electricity rate valid on the lookup date');
}

export function parseEia(html) {
  const $ = load(html);
  const period = clean($('body').text()).match(/Data for ([A-Za-z]+ 20\d{2})/)?.[1];
  if (!period) throw new Error('Missing EIA reporting period');
  const result = [];
  for (const row of $('tr').toArray()) {
    const cells = $(row).children('td,th');
    if (cells.length < 5) continue;
    const name = clean(cells.eq(0).text()).replace(/[0-9]+$/, '').trim();
    const rate = Number(clean(cells.eq(1).text()));
    if (!name || !Number.isFinite(rate) || rate <= 0 || rate > 100) continue;
    result.push({ country: 'US', state: /U\.S\. Total|United States/i.test(name) ? '' : name, rate: Number((rate / 100).toFixed(6)), currency: 'USD', period, sourceName: 'EIA · residential average', sourceUrl: 'https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a', note: 'Published average residential electricity price, not your individual utility tariff. Includes delivered electricity costs.', checkedAt: now() });
  }
  if (!result.some(region => region.state === '')) throw new Error('EIA national row not found');
  return result;
}

export function parseEurostat(json) {
  if (!json.dimension?.time || !json.dimension?.geo || !json.value) throw new Error('Unexpected Eurostat response');
  const result = [];
  const timeIndices = json.dimension.time.category.index;
  const geoIndices = json.dimension.geo.category.index;
  const timePosition = json.id.indexOf('time');
  const geoPosition = json.id.indexOf('geo');
  const stride = position => json.size.slice(position + 1).reduce((a, b) => a * b, 1);
  for (const [geo, geoIndex] of Object.entries(geoIndices)) {
    if (geo.length !== 2 || ['UK', 'EA', 'EU'].includes(geo)) continue;
    const times = Object.entries(timeIndices).sort(([a], [b]) => b.localeCompare(a));
    for (const [period, timeIndex] of times) {
      const value = json.value[Number(geoIndex) * stride(geoPosition) + Number(timeIndex) * stride(timePosition)];
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
      result.push({ country: geo === 'EL' ? 'GR' : geo, state: '', rate: value, currency: 'EUR', period, sourceName: 'Eurostat · household average', sourceUrl: 'https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table?lang=en', note: 'National household average, 2,500–4,999 kWh/year, all taxes included. Reported in EUR even outside the euro area.', checkedAt: now() });
      break;
    }
  }
  if (!result.length) throw new Error('No Eurostat observations');
  return result;
}

const tasks = [
  ['Ofgem', async () => { const region = parseOfgem(await (await get('https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges')).text()); data.regions = [...data.regions.filter(x => x.country !== 'GB'), region]; }],
  ['EIA', async () => { const regions = parseEia(await (await get('https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a')).text()); data.regions = [...data.regions.filter(x => x.country !== 'US'), ...regions]; }],
  ['Eurostat', async () => {
    const url = new URL('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nrg_pc_204');
    url.search = new URLSearchParams({ lang: 'en', currency: 'EUR', nrg_cons: 'KWH2500-4999', tax: 'I_TAX', unit: 'KWH', siec: 'E7000', sinceTimePeriod: String(new Date().getUTCFullYear() - 2) }).toString();
    const regions = parseEurostat(await (await get(url)).json());
    const countries = new Set(regions.map(x => x.country));
    data.regions = [...data.regions.filter(x => !countries.has(x.country) && !['EA', 'EU'].includes(x.country)), ...regions];
  }],
  ...['SOL', 'ETH'].map(coin => [coin, async () => {
    const [metadata, simulator] = await Promise.all([
      get(`https://api.unmineable.com/v4/coin/${coin}`).then(r => r.json()),
      get('https://api.unmineable.dev/v1/simulator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'advanced', coin, algorithm: 'randomx', hashrate_hs: '1000', scenario_set: 'default', referral_discount: false }) }).then(r => r.json()),
    ]);
    if (!metadata.success || !simulator.success) throw new Error('Pool metadata or yield unavailable');
    const algorithm = simulator.data.algorithms.find(x => x.algorithm === 'randomx');
    const rewardPerDayAt1000 = Number(algorithm?.windows?.['1d']?.scenarios?.spot_now?.auto_convert?.payout_coin);
    if (!Number.isFinite(rewardPerDayAt1000) || rewardPerDayAt1000 <= 0) throw new Error('Pool returned no valid daily yield');
    const minimum = Number(metadata.data.payment_threshold);
    if (!Number.isFinite(minimum) || minimum <= 0) throw new Error('Pool returned no payout threshold');
    data.coins[coin] = { minimum, paymentEnabled: metadata.data.payment_enabled, rewardPerDayAt1000, poolFee: Number(algorithm.assumptions.fee_ratio), generatedAt: new Date(algorithm.assumptions.generated_at).toISOString(), checkedAt: now(), sourceUrl: 'https://unmineable.com/api', metadataSourceUrl: `https://unmineable.com/coins/${coin}` };
  }]),
];

// Importing parsers in tests has no network or filesystem side effects.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();

async function run() {
  const results = await Promise.allSettled(tasks.map(async ([name, task]) => { await task(); return name; }));
  results.forEach((result, i) => {
    if (result.status === 'rejected') { data.errors.push(`${tasks[i][0]}: ${result.reason.message}`); console.error(data.errors.at(-1)); }
    else console.log(`Updated ${result.value}`);
  });
  await mkdir(new URL('../public/data/', import.meta.url), { recursive: true });
  await writeFile(output, JSON.stringify(data, null, 2) + '\n');
  console.log(`Saved ${data.regions.length} regional reference rates. Existing source dates are preserved on failure.`);
  if (!data.regions.length || !Object.keys(data.coins).length) process.exitCode = 1;
}
