import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coin, Miner, MiningState } from '../types';
import { validAddress } from '../../shared/coins.js';

export const initialState: MiningState = { running: false, phase: 'idle', status: 'Not mining', hashrate: 0, accepted: 0, rejected: 0, threads: 0, progress: 0 };
let loader: Promise<void> | undefined;
function loadEngine() {
  if (window.RandomXEmbed) return Promise.resolve();
  if (!loader) loader = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(`${import.meta.env.BASE_URL}miner/embed.js`, location.href).href;
    script.dataset.auto = 'false';
    script.onload = () => window.RandomXEmbed ? resolve() : reject(new Error('The mining engine did not load.'));
    script.onerror = () => reject(new Error('The browser could not load the mining engine. Check your connection.'));
    document.head.appendChild(script);
  }).catch(error => { loader = undefined; throw error; });
  return loader;
}

export function validateBridge(value: string) {
  try {
    const url = new URL(value);
    return ['ws:', 'wss:'].includes(url.protocol) && !url.username && !url.password && !url.hash && (location.protocol !== 'https:' || url.protocol === 'wss:');
  } catch { return false; }
}

export function useMining(onStop: () => void) {
  const [state, setState] = useState<MiningState>(initialState);
  const [elapsed, setElapsed] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [session, setSession] = useState(0);
  const [error, setError] = useState('');
  const miner = useRef<Miner | null>(null);
  const intent = useRef(0);
  const started = useRef(0);
  const running = useRef(false);
  const pending = useRef(false);
  const current = useRef(initialState);
  const stopCallback = useRef(onStop);
  stopCallback.current = onStop;

  const stop = useCallback((reason = 'Stopped. Ready when you are.') => {
    ++intent.current;
    pending.current = false;
    if (started.current) setElapsed((Date.now() - started.current) / 1000);
    started.current = 0;
    running.current = false;
    miner.current?.stop(reason);
    miner.current?.destroy(); miner.current = null;
    setState(s => ({ ...s, running: false, phase: 'stopped', hashrate: 0, status: reason }));
    stopCallback.current();
  }, []);

  useEffect(() => {
    const hidden = () => { if (document.hidden && (running.current || pending.current)) stop('Paused because you switched tabs. Start again when ready.'); };
    const leaving = () => stop('Page closed.');
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leaving);
    const interval = setInterval(() => {
      if (!running.current) return;
      setElapsed((Date.now() - started.current) / 1000);
      setHistory(values => [...values.slice(-59), current.current.hashrate]);
    }, 1000);
    return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', leaving); clearInterval(interval); ++intent.current; miner.current?.destroy(); };
  }, [stop]);

  const start = useCallback(async (coin: Coin, address: string, workload: number, bridge: string, consent: boolean) => {
    setError('');
    if (!validAddress(coin, address.trim())) { setError(`Enter a valid ${coin === 'SOL' ? 'Solana' : 'Ethereum'} public address.`); return; }
    if (!consent) { setError('Please agree to CPU and electricity use before starting.'); return; }
    if (!validateBridge(bridge)) { setError('A secure mining bridge is needed. Open Mining connection below to configure one.'); return; }
    if (document.hidden) return;
    const ticket = ++intent.current;
    pending.current = true;
    miner.current?.destroy(); miner.current = null;
    running.current = false; started.current = 0; current.current = initialState;
    setSession(n => n + 1); setElapsed(0); setHistory([]);
    setState({ ...initialState, running: true, phase: 'loading', status: 'Loading the mining engine…' });
    try {
      if (new URL(bridge).hostname.endsWith('.onrender.com')) {
        setState(s => ({ ...s, status: 'Waking the mining bridge. This can take a minute…' }));
        const health = new URL(bridge); health.protocol = 'https:'; health.pathname = '/health'; health.search = '';
        const response = await fetch(health, { signal: AbortSignal.timeout(90000), referrerPolicy: 'no-referrer' });
        if (!response.ok) throw new Error('The mining bridge could not wake up. Please try again.');
        if (ticket !== intent.current) return;
      }
      await loadEngine();
      if (ticket !== intent.current || document.hidden) return;
      const worker = 'ore-' + crypto.randomUUID().slice(0, 8);
      const rx = window.RandomXEmbed!.create({
        wallet: `${coin}:${address.trim()}.${worker}`, pool: 'rx.unmineable.com', port: 3333,
        proxy: bridge, routeQuery: false, mode: 'light', workload, headless: true,
        maxThreads: 4, replicas: 0, memory: 25, memoryCap: 1, workerName: worker,
        assetBase: new URL(`${import.meta.env.BASE_URL}miner/`, location.href).href,
      });
      miner.current = rx;
      rx.on('state', (next: MiningState) => {
        if (ticket !== intent.current) return;
        current.current = next;
        setState(next);
        if (next.running && !running.current) { started.current = Date.now(); running.current = true; }
        if (!next.running && running.current) {
          setElapsed((Date.now() - started.current) / 1000); started.current = 0; running.current = false;
          stopCallback.current();
        }
      });
      rx.on('error', (failure: { message: string }) => { if (ticket === intent.current) { setError(failure.message); stopCallback.current(); } });
      rx.on('consent-request', (request: { accept: () => boolean }) => { if (ticket === intent.current && !document.hidden) request.accept(); });
      if (rx.state.error) throw new Error(rx.state.error.message);
      rx.start();
    } catch (failure) {
      if (ticket !== intent.current) return;
      miner.current?.destroy(); miner.current = null;
      running.current = false;
      setError(failure instanceof Error ? failure.message : 'Mining could not start.');
      setState(s => ({ ...s, running: false, phase: 'error', status: 'Could not start' }));
      stopCallback.current();
    } finally {
      if (ticket === intent.current) pending.current = false;
    }
  }, []);
  return { state, elapsed, history, session, error, start, stop };
}
