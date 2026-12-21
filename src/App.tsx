import { useEffect, useRef, useState } from 'react';
import type { Coin, Reference } from './types';
import { COINS, validAddress } from '../shared/coins.js';
import { connectWallet, walletError } from './lib/wallets';
import { useMining, validateBridge } from './lib/mining';
import { Icon, Orbit } from './components/Icons';
import { Session } from './components/Session';
import { Energy } from './components/Energy';

export default function App() {
  const [coin, setCoin] = useState<Coin>('SOL');
  const [address, setAddress] = useState('');
  const [wallet, setWallet] = useState('');
  const [connecting, setConnecting] = useState('');
  const [walletNotice, setWalletNotice] = useState('');
  const [workload, setWorkload] = useState(25);
  const [consent, setConsent] = useState(false);
  const [bridge, setBridge] = useState(() => ['localhost', '127.0.0.1'].includes(location.hostname) ? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/mine` : import.meta.env.VITE_BRIDGE_URL || '');
  const [reference, setReference] = useState<Reference | null>(null);
  const [dataError, setDataError] = useState('');
  const [lastHashrate, setLastHashrate] = useState(0);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const mining = useMining(() => setConsent(false));
  const about = useRef<HTMLDialogElement>(null);
  const disconnectListeners = useRef<() => void>(() => {});
  const walletIntent = useRef(0);
  const metadata = reference?.coins[coin];
  const minimum = metadata?.minimum ?? COINS[coin].minimum;
  const bridgeReady = validateBridge(bridge);
  const averageHashrate = mining.history.length ? mining.history.reduce((sum, value) => sum + value, 0) / mining.history.length : lastHashrate;

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/reference.json`, { cache: 'no-cache' }).then(response => {
      if (!response.ok) throw new Error('Reference data unavailable'); return response.json();
    }).then(value => setReference(value)).catch(() => setDataError('Reference rates could not load. You can still enter your tariff manually.'));
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) fetch(`${import.meta.env.BASE_URL}runtime.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(value => { if (value?.bridgeUrl && validateBridge(value.bridgeUrl)) setBridge(value.bridgeUrl); }).catch(() => {});
    return () => { ++walletIntent.current; disconnectListeners.current(); };
  }, []);
  useEffect(() => { if (mining.state.hashrate > 0) setLastHashrate(mining.state.hashrate); }, [mining.state.hashrate]);

  function resetWallet() {
    ++walletIntent.current; disconnectListeners.current(); disconnectListeners.current = () => {};
    mining.stop('Wallet changed. Review your address and start again.');
    setWallet(''); setConsent(false); setWalletNotice(''); setLastHashrate(0);
  }
  async function connect(name: 'Phantom' | 'Trust Wallet') {
    resetWallet();
    const ticket = ++walletIntent.current;
    setConnecting(name);
    try {
      const result = await connectWallet(name);
      if (ticket !== walletIntent.current) return;
      setCoin(result.coin); setAddress(result.address); setWallet(name);
      setWalletNotice(`${name} connected for ${result.coin} payouts. Only your public address was requested.`);
      const changed = (value: any) => {
        mining.stop('Wallet account changed. Review the address and start again.');
        const next = Array.isArray(value) ? value[0] : value?.toString();
        setAddress(validAddress(result.coin, next || '') ? next : '');
        setConsent(false);
      };
      const disconnected = () => { mining.stop('Wallet disconnected.'); setWallet(''); setAddress(''); };
      result.provider.on?.(result.event, changed);
      result.provider.on?.('disconnect', disconnected);
      disconnectListeners.current = () => { result.provider.removeListener?.(result.event, changed); result.provider.removeListener?.('disconnect', disconnected); };
    } catch (error) { if (ticket === walletIntent.current) setWalletNotice(walletError(error)); }
    finally { if (ticket === walletIntent.current) setConnecting(''); }
  }

  return <>
    <header className="site-header"><a className="brand" href="#" aria-label="ore home">ore<span>.</span></a><nav aria-label="Main"><a href="#how-it-works">How it works</a><button onClick={() => about.current?.showModal()}>About mining</button><span className="header-label"><Icon name="monitor" />Browser mining</span></nav></header>
    <main className="page-shell">
      <section className="hero"><div><h1>Connect your wallet.<br />Share some computing power.<br />Receive crypto rewards.</h1><p>Browser mining, on your terms. Start small. See the cost.</p></div><Orbit active={mining.state.running} /></section>
      <div className="mining-panel" id="miner">
        <section className="setup-panel" aria-labelledby="setup-title"><h2 id="setup-title">Set up your miner</h2>
          <div className="wallet-buttons"><button className={`outline wallet-button ${wallet === 'Phantom' ? 'selected' : ''}`} disabled={!!connecting || mining.state.running} onClick={() => void connect('Phantom')}><Icon name="ghost" size={25} /><span>{connecting === 'Phantom' ? 'Connecting…' : 'Phantom'}<small>Solana address</small></span></button><button className={`outline wallet-button ${wallet === 'Trust Wallet' ? 'selected' : ''}`} disabled={!!connecting || mining.state.running} onClick={() => void connect('Trust Wallet')}><Icon name="shield" size={25} /><span>{connecting === 'Trust Wallet' ? 'Connecting…' : 'Trust Wallet'}<small>Ethereum address</small></span></button></div>
          <div className="receive-row"><label htmlFor="payout-coin">Receive</label><select id="payout-coin" value={coin} disabled={mining.state.running || !!connecting} onChange={event => { resetWallet(); setCoin(event.target.value as Coin); setAddress(''); }}><option value="SOL">SOL · Solana</option><option value="ETH">ETH · Ethereum</option></select><span>Or paste an address below</span></div>
          <label className="field"><span>Public wallet address</span><input value={address} autoComplete="off" spellCheck={false} disabled={mining.state.running || !!connecting} placeholder={`Your ${COINS[coin].name} public address`} aria-describedby="wallet-help" onChange={event => { if (wallet) resetWallet(); setAddress(event.target.value); setConsent(false); }} /></label>
          <p className="small muted" id="wallet-help">Public address only. No signing or spending permissions.</p>
          {walletNotice && <p className="inline-notice small" role="status">{walletNotice}{wallet && <button className="text-button" onClick={() => { resetWallet(); setAddress(''); }}>Clear wallet</button>}</p>}
          <div className="cpu-control"><label htmlFor="cpu-budget">CPU budget <strong>{workload}%</strong></label><input id="cpu-budget" aria-label="CPU budget" type="range" min="10" max="80" step="5" disabled={mining.state.running} value={workload} style={{ '--range-progress': `${(workload - 10) / 70 * 100}%` } as React.CSSProperties} onChange={event => { setWorkload(Number(event.target.value)); setConsent(false); }} /><div className="range-labels"><span>Light</span><span>Balanced</span><span>Higher · 80% cap</span></div><p className="small muted">A worker budget, not a speed guarantee. Up to 4 workers, ~300 MB each. Stop to change it.</p></div>
          <label className="consent"><input type="checkbox" checked={consent} onChange={event => { setConsent(event.target.checked); if (!event.target.checked && mining.state.running) mining.stop('Consent withdrawn.'); }} /><span>I agree to use my device’s CPU and electricity.</span></label>
          <p className="payout-note">Mines XMR → paid in {coin} by <a href={`https://unmineable.com/coins/${coin}`} target="_blank" rel="noreferrer">unMineable</a>. Pool minimum: {minimum} {coin} on {COINS[coin].network}.</p>
          {metadata?.paymentEnabled === false && <p className="inline-error">The pool currently reports payouts disabled for this coin. Choose another payout coin.</p>}
          <button className={`primary ${mining.state.running ? 'stop-button' : ''}`} disabled={!mining.state.running && (metadata?.paymentEnabled === false || !bridgeReady)} onClick={event => { if (!event.isTrusted) return; if (mining.state.running) mining.stop(); else { setLastHashrate(0); void mining.start(coin, address, workload, bridge, consent); } }}><Icon name={mining.state.running ? 'stop' : 'play'} size={23} />{mining.state.running ? 'Stop mining' : 'Start mining'}</button>
          <p className="small muted start-note">Stops when you switch tabs or leave this page.</p>
          {mining.error && <p className="inline-error" role="alert">{mining.error}</p>}
          {!bridgeReady && <p className="inline-notice small">A mining bridge must be configured to start. Wallet and cost tools are available.</p>}
          <details className="connection-details" open={connectionOpen} onToggle={event => setConnectionOpen(event.currentTarget.open)}><summary>Mining connection</summary><label className="field"><span>WebSocket bridge URL</span><input type="url" value={bridge} placeholder="wss://your-bridge.example/mine" disabled={mining.state.running} onChange={event => { setBridge(event.target.value.trim()); setConsent(false); }} /></label><p className="micro muted">Use a bridge you trust: it routes your public wallet address and mining work to the pool. A third-party bridge could misroute work. This project includes a bridge you can host yourself.</p></details>
        </section>
        <Session state={mining.state} elapsed={mining.elapsed} history={mining.history} coin={coin} address={address.trim()} />
      </div>
      <p className="energy-warning">Mining uses electricity and can warm your device. Rewards may be lower than energy costs. Pool balances are held by unMineable until its payout threshold is reached.</p>
      {dataError && <p className="inline-notice" role="status">{dataError}</p>}
      <Energy reference={reference} coin={coin} hashrate={mining.state.running ? averageHashrate : lastHashrate} elapsed={mining.elapsed} session={mining.session} />
      <section className="steps" id="how-it-works" aria-label="How it works"><div><strong>01</strong><p>Add your wallet<small>Connect an extension or paste a public address.</small></p></div><div><strong>02</strong><p>Choose your power<small>Set your budget and check the electricity cost.</small></p></div><div><strong>03</strong><p>Mine on your terms<small>Start with consent. Stop whenever you like.</small></p></div></section>
      <footer className="site-footer"><span>ore. · A small experiment in browser mining.</span><a href="https://github.com/mysticalg/ore-browser-miner" target="_blank" rel="noreferrer">Source code <Icon name="arrow" size={14} /></a></footer>
    </main>
    <dialog ref={about} className="about-dialog"><button className="dialog-close" aria-label="Close about mining" onClick={() => about.current?.close()}><Icon name="close" /></button><h2>A little context.</h2><p>Your browser does Monero mining work using its CPU. unMineable converts credited rewards into SOL or ETH and holds the pool balance until it reaches the payout minimum. This does not directly mine Solana or Ethereum.</p><p>Connecting a wallet only supplies a public receiving address. It does not authorize mining, signing, transfers, or spending. Review the network and address before starting.</p><p>Browser mining is less efficient than native mining. Energy costs can exceed the rewards, and reaching a payout minimum can take a long time. The cost tool uses an editable power assumption because browsers cannot read real wall power.</p><p>Mining runs only after you opt in and press Start. Stop, changing accounts, switching tabs, or leaving the page ends the session. You must consent again to restart.</p><a className="text-link" href="https://unmineable.com/support" target="_blank" rel="noreferrer">Pool rules and support <Icon name="arrow" size={15} /></a></dialog>
  </>;
}
