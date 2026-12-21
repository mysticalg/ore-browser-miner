import { useEffect, useRef, useState } from 'react';
import type { Coin, CoinReference, Reference, RegionRate } from '../types';
import { estimateEnergy, estimateRewards } from '../../shared/energy.js';
import { Icon } from './Icons';

const displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryName = (code: string) => displayNames.of(code) || code;
const currencies = ['USD', 'GBP', 'EUR', 'CAD', 'AUD', 'NZD', 'INR', 'JPY', 'SGD', 'BRL', 'ZAR'];
const manualCountries = ['GB', 'US', 'CA', 'AU', 'NZ', 'IN', 'JP', 'SG', 'BR', 'ZA'];
const states = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming'.split('|');
const dateText = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Energy({ reference, coin, hashrate, elapsed, session }: { reference: Reference | null; coin: Coin; hashrate: number; elapsed: number; session: number }) {
  const [country, setCountry] = useState('');
  const [state, setState] = useState('');
  const [location, setLocation] = useState('');
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const [watts, setWatts] = useState('25');
  const [rate, setRate] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [source, setSource] = useState<RegionRate | null>(null);
  const [manual, setManual] = useState(false);
  const [energy, setEnergy] = useState(0);
  const [price, setPrice] = useState<{ coin: Coin; currency: string; value: number; time: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState('');
  const [yieldInfo, setYieldInfo] = useState<CoinReference | null>(null);
  const prior = useRef({ session, elapsed });
  const marketRequest = useRef(0);

  const countries = [...new Set([...manualCountries, ...reference?.regions.map(x => x.country) || [], ...(country ? [country] : [])])].sort((a, b) => countryName(a).localeCompare(countryName(b)));
  const numericWatts = watts.trim() === '' ? NaN : Number(watts);
  const numericRate = rate.trim() === '' ? NaN : Number(rate);
  const powerValid = Number.isFinite(numericWatts) && numericWatts >= 0 && numericWatts <= 2000;
  const rateValid = Number.isFinite(numericRate) && numericRate >= 0 && numericRate <= 10000;
  const daily = estimateEnergy(powerValid ? numericWatts : NaN, 24, rateValid ? numericRate : NaN);
  const poolData = yieldInfo || reference?.coins[coin];
  const priceValid = price?.coin === coin && price.currency === currency ? price : null;
  const rewardFresh = poolData && Date.now() - Date.parse(poolData.checkedAt) < 48 * 3600 * 1000;
  const projection = estimateRewards(hashrate, rewardFresh ? poolData?.rewardPerDayAt1000 : NaN, priceValid?.value ?? NaN, daily?.cost ?? NaN);
  const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
  const daysToPayout = projection.coin && poolData ? poolData.minimum / projection.coin : null;

  useEffect(() => {
    const previous = prior.current;
    if (previous.session !== session || elapsed < previous.elapsed) setEnergy(0);
    else if (powerValid) setEnergy(value => value + numericWatts / 1000 * (elapsed - previous.elapsed) / 3600);
    prior.current = { session, elapsed };
  }, [elapsed, session, numericWatts, powerValid]);
  useEffect(() => { setYieldInfo(null); }, [coin]);

  function selectRate(nextCountry: string, nextState = '') {
    setCountry(nextCountry); setState(nextState); setManual(false); setNotice('');
    const found = reference?.regions.find(x => x.country === nextCountry && x.state === nextState) || reference?.regions.find(x => x.country === nextCountry && x.state === '');
    if (found) { setSource(found); setRate(String(found.rate)); setCurrency(found.currency); }
    else { setSource(null); setRate(''); setNotice(nextCountry ? 'No verified reference rate is available here yet. Enter the unit rate from your electricity bill.' : ''); }
  }
  // A slow data download can finish after the visitor chooses their country.
  useEffect(() => {
    if (!country || source || manual || rate) return;
    const found = reference?.regions.find(x => x.country === country && x.state === state);
    if (found) { setSource(found); setRate(String(found.rate)); setCurrency(found.currency); setNotice(''); }
  }, [reference, country, state, source, manual, rate]);

  async function findRegion() {
    setLocating(true); setNotice('');
    try {
      const response = await fetch('https://ipwho.is/?fields=success,country,country_code,region,region_code,city', { signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('Location lookup was unavailable.');
      const result = await response.json();
      if (!result.success || !/^[A-Z]{2}$/.test(result.country_code)) throw new Error('Location lookup was unavailable.');
      setLocation([result.city, result.region, result.country].filter(Boolean).join(', '));
      const nextState = result.country_code === 'US' && states.includes(result.region) ? result.region : '';
      selectRate(result.country_code, nextState);
      if (result.country_code === 'GB' && /Northern Ireland/i.test(result.region || '')) {
        setSource(null); setRate(''); setManual(true); setNotice('Ofgem rates do not cover Northern Ireland. Please enter your supplier’s unit rate.');
      }
    } catch { setNotice('Could not locate your region. Choose a country below or enter your tariff.'); }
    finally { setLocating(false); }
  }

  async function refreshPrices() {
    const ticket = ++marketRequest.current;
    setRefreshing(true); setMarketError('');
    const results = await Promise.allSettled([
      fetch(`https://api.coinbase.com/v2/prices/${coin}-${currency}/spot`, { signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer' }).then(async response => {
        if (!response.ok) throw new Error('Market price unavailable');
        const result = await response.json(); const value = Number(result.data?.amount);
        if (!(value > 0)) throw new Error('Market price unavailable');
        return value;
      }),
      fetch('https://api.unmineable.dev/v1/simulator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer', body: JSON.stringify({ mode: 'advanced', coin, algorithm: 'randomx', hashrate_hs: '1000', scenario_set: 'default', referral_discount: false }) }).then(async response => {
        if (!response.ok) throw new Error('Pool yield refresh unavailable');
        const result = await response.json();
        const algorithm = result.data?.algorithms?.find((x: { algorithm: string }) => x.algorithm === 'randomx');
        const value = Number(algorithm?.windows?.['1d']?.scenarios?.spot_now?.auto_convert?.payout_coin);
        if (!(value > 0)) throw new Error('Pool yield refresh unavailable');
        return { ...(reference?.coins[coin] || { minimum: coin === 'SOL' ? 0.05 : 0.025, paymentEnabled: true, metadataSourceUrl: `https://unmineable.com/coins/${coin}` }), rewardPerDayAt1000: value, poolFee: Number(algorithm.assumptions.fee_ratio), generatedAt: new Date(algorithm.assumptions.generated_at).toISOString(), checkedAt: new Date().toISOString(), sourceUrl: 'https://unmineable.com/api' } as CoinReference;
      }),
    ]);
    if (ticket !== marketRequest.current) return;
    if (results[0].status === 'fulfilled') setPrice({ coin, currency, value: results[0].value, time: new Date().toISOString() });
    else { setPrice(null); setMarketError('Live market price is unavailable. Fiat reward estimates are hidden.'); }
    if (results[1].status === 'fulfilled') setYieldInfo(results[1].value);
    else if (!reference?.coins[coin] || Date.now() - Date.parse(reference.coins[coin]!.checkedAt) > 48 * 3600 * 1000) setMarketError(message => `${message} Pool yield is unavailable; reward estimates are hidden.`.trim());
    setRefreshing(false);
  }
  useEffect(() => { void refreshPrices(); return () => { ++marketRequest.current; }; }, [coin, currency]);

  return <section id="energy" className="energy-section" aria-labelledby="energy-title">
    <div className="section-heading"><div><h2 id="energy-title">Know what it costs.</h2><p>A clearer picture of power, price, and reward.</p></div><button className="outline location-button" onClick={findRegion} disabled={locating}><Icon name="location" />{locating ? 'Finding region…' : 'Find my region'}</button></div>
    <div className="energy-columns">
      <div className="energy-inputs"><p className="muted">Approximate location only. You can also choose a country below.</p><p className="micro muted">Location lookup shares your IP with <a href="https://ipwhois.io/privacy" target="_blank" rel="noreferrer">ipwho.is</a> only when you click. VPN locations can be wrong.</p>
        {location && <p className="location-result">Approximate location: {location}</p>}
        <label className="field"><span>Electricity region</span><select value={country} onChange={event => { setLocation(''); selectRate(event.target.value); }}><option value="">Choose country</option>{countries.map(value => <option key={value} value={value}>{countryName(value)}</option>)}</select></label>
        {country === 'US' && <label className="field"><span>State</span><select value={state} onChange={event => selectRate('US', event.target.value)}><option value="">US national average</option>{states.map(value => <option key={value}>{value}</option>)}</select></label>}
        <div className="energy-fields"><label className="field"><span>Added power (W)</span><input type="number" min="0" max="2000" step="1" value={watts} onChange={event => setWatts(event.target.value)} /></label><div className="tariff-field"><label className="field"><span>Price per kWh ({currency})</span><input type="number" min="0" max="10000" step="any" placeholder="Your tariff" value={rate} onChange={event => { setRate(event.target.value); setManual(true); }} /></label><label className="field currency-field"><span className="sr-only">Tariff currency</span><select value={currency} onChange={event => { setCurrency(event.target.value); setRate(''); setSource(null); setManual(true); setNotice('Enter your tariff in the selected currency.'); }}>{currencies.map(value => <option key={value}>{value}</option>)}</select></label></div></div>
        <p className="muted small">Power is an estimate. The default 25 W is an assumption, not a device reading. Use a plug-meter reading for a better result.</p>
        {currency === 'GBP' && <p className="micro muted">Enter pounds per kWh: 26.32p = £0.2632. Existing daily standing charges are excluded.</p>}
        <p className="small muted source-note">Rate source: {manual ? 'Your entered tariff.' : source ? <><a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.sourceName}</a> · {source.period}.<br />Checked {dateText(source.checkedAt)}. {source.note}</> : 'Look up your region or enter the rate from your bill.'}</p>
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        {(!powerValid || (rate !== '' && !rateValid)) && <p className="inline-error" role="alert">Enter valid, non-negative power and tariff values.</p>}
      </div>
      <div className="energy-results"><dl className="stat-list"><div><dt>Energy for 1 hour</dt><dd>{powerValid ? `${(numericWatts / 1000).toFixed(3)} kWh` : '—'}</dd></div><div><dt>Electricity / day</dt><dd>{money(daily?.cost)}</dd></div><div><dt>Mining rewards / day</dt><dd>{money(projection.fiat)}</dd></div><div><dt>After electricity / day</dt><dd className={projection.net !== null && projection.net < 0 ? 'negative' : ''}>{money(projection.net)}</dd></div></dl>
        <p className="small muted">{projection.coin ? `Estimated ${projection.coin.toFixed(8)} ${coin}/day at ${hashrate.toFixed(1)} H/s. ${((poolData?.poolFee || 0) * 100).toFixed(0)}% pool fee included.` : 'Start mining to estimate rewards from your hashrate.'}</p>
        {projection.net !== null && projection.net < 0 && <p className="loss-note">At these inputs, electricity costs more than the mining rewards.</p>}
        <div className="conversion-row"><strong>1 {coin} = {priceValid ? money(priceValid.value) : '—'} <span>{currency}</span></strong><button className="text-button" disabled={refreshing} onClick={() => void refreshPrices()}>Refresh prices <Icon name="refresh" size={17} /></button></div>
        <div className="source-note micro muted">{priceValid && <>Price: Coinbase · {dateText(priceValid.time)}.<br /></>}{poolData && <>Yield: <a href="https://unmineable.com/api" target="_blank" rel="noreferrer">unMineable spot simulator</a> · {dateText(poolData.checkedAt)}.</>}</div>
        {marketError && <p className="inline-notice small" role="status">{marketError}</p>}
        <div className="session-energy"><span>This session <strong>{energy.toFixed(5)} kWh</strong></span><span>Estimated energy cost <strong>{money(rateValid ? energy * numericRate : null)}</strong></span></div>
        {daysToPayout && <p className="micro muted">At the current hashrate and yield, reaching the pool minimum from zero would take about {Math.ceil(daysToPayout).toLocaleString()} days of continuous mining. This can change substantially.</p>}
      </div>
    </div><p className="energy-disclaimer">Daily figures assume 24 hours at the current power and hashrate. Actual rewards depend on accepted work, pool rules, and prices. Estimates are not a balance or a guaranteed payout.</p>
  </section>;
}
