import type { Coin, Provider, SolanaProvider } from '../types';
import { validAddress } from '../../shared/coins.js';

const providers = new Map<string, Provider>();
window.addEventListener('eip6963:announceProvider', ((event: CustomEvent) => {
  const { info, provider } = event.detail || {};
  if (info?.rdns && provider?.request) providers.set(info.rdns, provider);
}) as EventListener);
window.dispatchEvent(new Event('eip6963:requestProvider'));

export async function connectWallet(name: 'Phantom' | 'Trust Wallet'): Promise<{ coin: Coin; address: string; provider: Provider | SolanaProvider; event: string }> {
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  if (name === 'Phantom') {
    const provider = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : undefined);
    if (!provider) throw new Error('Phantom is not available in this browser. Open this page in the browser where it is installed, or paste your Solana address.');
    const result = await provider.connect();
    const address = result.publicKey.toString();
    if (!validAddress('SOL', address)) throw new Error('Phantom did not return a valid Solana address.');
    return { coin: 'SOL', address, provider, event: 'accountChanged' };
  }
  const discovered = [...providers.entries()].find(([rdns]) => /(^|\.)trustwallet\./i.test(rdns))?.[1];
  const provider = discovered || window.trustwallet?.ethereum || (window.trustwallet?.request ? window.trustwallet : undefined) ||
    window.ethereum?.providers?.find(p => p.isTrust || p.isTrustWallet) ||
    ((window.ethereum?.isTrust || window.ethereum?.isTrustWallet) ? window.ethereum : undefined);
  if (!provider) throw new Error('Trust Wallet is not available in this browser. Open this page where the extension is installed, or paste your Ethereum address.');
  const result = await provider.request({ method: 'eth_requestAccounts' });
  const address = Array.isArray(result) ? result[0] : '';
  if (!validAddress('ETH', address)) throw new Error('Trust Wallet did not return a valid Ethereum address.');
  return { coin: 'ETH', address, provider, event: 'accountsChanged' };
}

export function walletError(error: unknown) {
  if (typeof error === 'object' && error && 'code' in error && error.code === 4001) return 'Wallet connection cancelled. You can try again or paste an address.';
  return error instanceof Error ? error.message : 'The wallet could not connect. Try again or paste your public address.';
}
