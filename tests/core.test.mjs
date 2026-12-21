import test from 'node:test';
import assert from 'node:assert/strict';
import { validAddress, parseLogin } from '../shared/coins.js';
import { estimateEnergy, estimateRewards } from '../shared/energy.js';
import { parseOfgem, parseEurostat, parseEia } from '../scripts/update-data.mjs';

const sol = '26qv4GCcx98RihuK3c4T6ozB3J7L6VwCuFVc7Ta2A3Uo';
const eth = '0x52908400098527886E0F7030069857D2E4169EE7';
test('addresses require the selected payout network and reject null/bad-checksum addresses', () => {
  assert.equal(validAddress('SOL', sol), true);
  assert.equal(validAddress('ETH', eth), true);
  assert.equal(validAddress('ETH', eth.slice(0, -1) + '8'), false);
  assert.equal(validAddress('SOL', eth), false);
  assert.equal(validAddress('ETH', sol), false);
  assert.equal(validAddress('ETH', '0x' + '0'.repeat(40)), false);
  assert.equal(validAddress('SOL', '1'.repeat(32)), false);
  assert.equal(validAddress('SOL', 'hello world seed phrase'), false);
});
test('pool login preserves the visitor wallet and rejects login injection and alternate coins', () => {
  assert.deepEqual(parseLogin(`SOL:${sol}.ore-browser1`), { coin: 'SOL', address: sol, worker: 'ore-browser1', login: `SOL:${sol}.ore-browser1` });
  for (const login of [`SOL:${sol}.worker`, `SOL:${sol}.ore-worker\n`, `BTC:${sol}.ore-worker`, `SOL:${sol}.ore-worker#referral`, {}, '']) assert.equal(parseLogin(login), null);
});
test('energy math uses watts, hours, and whole currency units, including free electricity', () => {
  const estimate = estimateEnergy(25, 24, 0.2632);
  assert.ok(Math.abs(estimate.kWh - 0.6) < 1e-12);
  assert.ok(Math.abs(estimate.cost - 0.15792) < 1e-12);
  assert.deepEqual(estimateEnergy(100, 1, 0), { kWh: 0.1, cost: 0 });
  assert.equal(estimateEnergy(25, 1, NaN).cost, null);
  assert.equal(estimateEnergy(-25, 1, 1), null);
});
test('daily reward projection scales the net pool yield and does not fabricate missing data', () => {
  assert.deepEqual(estimateRewards(100, 0.0004, 50, 0.15), { coin: 0.00004, fiat: 0.002, net: -0.148 });
  assert.deepEqual(estimateRewards(0, 0.0004, 50, 0.15), { coin: null, fiat: null, net: null });
  assert.equal(estimateRewards(100, 0.0004, NaN, 0.15).fiat, null);
});
test('Ofgem chooses the period in force, not the newly announced future rate', () => {
  const html = '<table><thead><tr><th></th><th>1 October to 31 December 2026</th><th>1 January to 31 March 2027</th></tr></thead><tbody><tr><th>Electricity</th><td>26.32 pence per kWh</td><td>32.69 pence per kWh</td></tr></tbody></table>';
  assert.equal(parseOfgem(html, new Date('2026-12-21')).rate, 0.2632);
  assert.ok(Math.abs(parseOfgem(html, new Date('2027-01-01')).rate - 0.3269) < 1e-12);
  assert.throws(() => parseOfgem(html, new Date('2027-05-01')), /No Ofgem/);
});
test('Eurostat selects each country’s latest available observation using dimension strides', () => {
  const json = { id: ['geo', 'time'], size: [2, 2], dimension: { geo: { category: { index: { DE: 0, EL: 1 } } }, time: { category: { index: { '2025-S2': 0, '2026-S1': 1 } } } }, value: { 0: 0.38, 1: 0.36, 2: 0.24 } };
  const result = parseEurostat(json);
  assert.equal(result[0].rate, 0.36);
  assert.equal(result[0].period, '2026-S1');
  assert.equal(result[1].country, 'GR');
  assert.equal(result[1].period, '2025-S2');
});
test('EIA selects residential current-period cents and converts to USD per kWh', () => {
  const result = parseEia('<body>Data for September 2026<table><tr><td>California</td><td>32.5</td><td>31.0</td><td>22</td><td>20</td></tr><tr><td>U.S. Total</td><td>17.5</td><td>16.0</td><td>12</td><td>11</td></tr></table></body>');
  assert.equal(result[0].rate, 0.325);
  assert.equal(result[1].state, '');
  assert.equal(result[1].period, 'September 2026');
});
