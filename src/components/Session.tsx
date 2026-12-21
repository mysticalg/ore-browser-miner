import { useId } from 'react';
import type { Coin, MiningState } from '../types';
import { COINS, validAddress } from '../../shared/coins.js';
import { Icon } from './Icons';

export function Session({ state, elapsed, history, coin, address }: { state: MiningState; elapsed: number; history: number[]; coin: Coin; address: string }) {
  const chartId = useId();
  const ceiling = Math.max(100, Math.ceil(Math.max(...history, 0) / 50) * 50);
  const points = history.map((rate, i) => `${32 + i / 59 * 498},${145 - rate / ceiling * 125}`).join(' ');
  const time = `${Math.floor(elapsed / 3600).toString().padStart(2, '0')}:${Math.floor(elapsed / 60 % 60).toString().padStart(2, '0')}:${Math.floor(elapsed % 60).toString().padStart(2, '0')}`;
  return <section className="session-panel" aria-labelledby="session-title">
    <h2 id="session-title">Your session</h2>
    <p className="miner-status" role="status"><span className={`status-dot ${state.running ? 'live' : ''}`} />{state.status}</p>
    <div className="hashrate"><strong>{state.hashrate.toLocaleString(undefined, { maximumFractionDigits: 1 })}</strong><span>H/s</span></div>
    <div className="chart" role="img" aria-label={`Hashrate over the last 60 seconds. Currently ${state.hashrate.toFixed(1)} hashes per second.`}>
      <svg viewBox="0 0 550 165" preserveAspectRatio="none" aria-hidden="true">
        <defs><clipPath id={chartId}><rect x="32" y="14" width="500" height="135" /></clipPath></defs>
        {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="32" x2="532" y1={20 + i * 31.25} y2={20 + i * 31.25} /><text x="23" y={24 + i * 31.25} textAnchor="end">{Math.round(ceiling * (1 - i / 4))}</text></g>)}
        {history.some(x => x > 0) && <polyline points={points} fill="none" className="chart-line" clipPath={`url(#${chartId})`} />}
      </svg>
      {!history.some(x => x > 0) && <span className="chart-empty">{state.running ? 'Preparing your first hash…' : 'Waiting for your first hash'}</span>}
    </div>
    <dl className="stat-list"><div><dt>Accepted shares</dt><dd>{state.accepted}</dd></div><div><dt>Rejected shares</dt><dd>{state.rejected}</dd></div><div><dt>Session time</dt><dd>{time}</dd></div><div><dt>Payout network</dt><dd>{COINS[coin].network}</dd></div></dl>
    {validAddress(coin, address) ? <a className="text-link" href={`https://unmineable.com/${coin}/address/${encodeURIComponent(address)}`} target="_blank" rel="noreferrer">Check pool balance <Icon name="arrow" size={16} /></a> : <p className="muted small">Add your wallet to open its pool dashboard.</p>}
    {state.running && <p className="small muted">{state.threads} worker{state.threads !== 1 ? 's' : ''}{state.engine ? ` · ~${Math.round(state.engine.memoryMiB)} MB memory` : ''}. Shares count only after the pool accepts them.</p>}
  </section>;
}
