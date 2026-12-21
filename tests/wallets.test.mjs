import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { validAddress } from '../shared/coins.js';

const source = await readFile(new URL('../src/lib/wallets.ts', import.meta.url), 'utf8');
const javascript = stripTypeScriptTypes(source, { mode: 'strip' })
  .replace(/import \{ validAddress \} from '[^']+';/, '')
  .replace(/^export /gm, '') + '\nexports.connectWallet = connectWallet; exports.walletError = walletError;';
const sol = '26qv4GCcx98RihuK3c4T6ozB3J7L6VwCuFVc7Ta2A3Uo';
const eth = '0x52908400098527886E0F7030069857D2E4169EE7';
function walletModule(properties = {}, announcements = []) {
  const listeners = new Map();
  const window = {
    ...properties,
    addEventListener(name, listener) { listeners.set(name, listener); },
    dispatchEvent(event) {
      if (event.type === 'eip6963:requestProvider') for (const detail of announcements) listeners.get('eip6963:announceProvider')?.({ detail });
    },
  };
  const exports = {};
  new Script(javascript).runInNewContext({ window, exports, validAddress, Event: class { constructor(type) { this.type = type; } }, console });
  return exports;
}
test('Phantom connection reads only a public Solana address', async () => {
  let connections = 0;
  const module = walletModule({ phantom: { solana: { async connect() { connections++; return { publicKey: { toString: () => sol } }; } } } });
  const result = await module.connectWallet('Phantom');
  assert.equal(connections, 1); assert.equal(result.coin, 'SOL'); assert.equal(result.address, sol);
});
test('Trust Wallet EIP-6963 discovery avoids another installed wallet and requests accounts only', async () => {
  const calls = [];
  const trust = { async request(value) { calls.push(value.method); return [eth]; } };
  const module = walletModule({ ethereum: { async request() { throw new Error('Wrong wallet selected'); } } }, [
    { info: { rdns: 'io.metamask' }, provider: { async request() { throw new Error('Wrong wallet selected'); } } },
    { info: { rdns: 'com.trustwallet.app' }, provider: trust },
  ]);
  const result = await module.connectWallet('Trust Wallet');
  assert.equal(result.provider, trust); assert.equal(result.coin, 'ETH'); assert.equal(result.address, eth);
  assert.deepEqual(calls, ['eth_requestAccounts']);
});
test('legacy Trust Wallet flags work without selecting an unrelated provider', async () => {
  const trust = { isTrustWallet: true, async request() { return [eth]; } };
  const module = walletModule({ ethereum: { providers: [{ isTrust: false }, trust] } });
  assert.equal((await module.connectWallet('Trust Wallet')).address, eth);
});
test('missing wallets and rejected permission requests are explained without requesting a seed', async () => {
  const module = walletModule();
  await assert.rejects(() => module.connectWallet('Phantom'), /not available/);
  await assert.rejects(() => module.connectWallet('Trust Wallet'), /not available/);
  assert.match(module.walletError({ code: 4001 }), /cancelled/);
});
