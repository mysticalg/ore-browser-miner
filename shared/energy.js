export function estimateEnergy(watts, hours, rate) {
  if (!Number.isFinite(watts) || watts < 0 || !Number.isFinite(hours) || hours < 0) return null;
  const kWh = watts / 1000 * hours;
  return { kWh, cost: Number.isFinite(rate) && rate >= 0 ? kWh * rate : null };
}

export function estimateRewards(hashrate, rewardAt1000, price, dailyCost) {
  const coin = Number.isFinite(hashrate) && hashrate > 0 && Number.isFinite(rewardAt1000) && rewardAt1000 > 0
    ? hashrate / 1000 * rewardAt1000 : null;
  const fiat = coin !== null && Number.isFinite(price) && price > 0 ? coin * price : null;
  return { coin, fiat, net: fiat !== null && Number.isFinite(dailyCost) ? fiat - dailyCost : null };
}
