import bs58 from 'bs58';
import { isAddress } from 'viem';

export const COINS = {
  SOL: { symbol: 'SOL', name: 'Solana', network: 'Solana', minimum: 0.05 },
  ETH: { symbol: 'ETH', name: 'Ethereum', network: 'Ethereum mainnet', minimum: 0.025 },
};

/** Format validation only. The user must verify ownership and the payout network. */
export function validAddress(coin, address) {
  if (typeof address !== 'string' || address !== address.trim()) return false;
  if (coin === 'ETH') return isAddress(address, { strict: true }) && !/^0x0{40}$/i.test(address);
  if (coin !== 'SOL' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  try { const bytes = bs58.decode(address); return bytes.length === 32 && bytes.some(byte => byte !== 0); }
  catch { return false; }
}

export function parseLogin(login) {
  if (typeof login !== 'string') return null;
  const match = /^(SOL|ETH):([A-Za-z0-9]+)\.(ore-[a-z0-9-]{1,40})$/.exec(login);
  if (!match || !validAddress(match[1], match[2])) return null;
  return { coin: match[1], address: match[2], worker: match[3], login };
}
