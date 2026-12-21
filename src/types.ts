export type Coin = 'SOL' | 'ETH';
export type MiningState = { running: boolean; phase: string; status: string; hashrate: number; accepted: number; rejected: number; threads: number; progress: number; engine?: { memoryMiB: number }; error?: { message: string } | null };
export type RegionRate = { country: string; state: string; rate: number; currency: string; period: string; sourceName: string; sourceUrl: string; note: string; checkedAt: string };
export type CoinReference = { minimum: number; paymentEnabled: boolean; rewardPerDayAt1000: number; poolFee: number; generatedAt: string; checkedAt: string; sourceUrl: string; metadataSourceUrl: string };
export type Reference = { generatedAt: string; regions: RegionRate[]; coins: Partial<Record<Coin, CoinReference>>; errors: string[] };
export type Provider = { request: (args: { method: string; params?: unknown }) => Promise<unknown>; on?: (name: string, handler: (...args: any[]) => void) => void; removeListener?: (name: string, handler: (...args: any[]) => void) => void; isTrust?: boolean; isTrustWallet?: boolean; providers?: Provider[] };
export type SolanaProvider = { connect: () => Promise<{ publicKey: { toString(): string } }>; disconnect?: () => Promise<void>; on?: (name: string, fn: (...args: any[]) => void) => void; removeListener?: (name: string, fn: (...args: any[]) => void) => void; isPhantom?: boolean };
export type Miner = { state: MiningState; on: (name: string, fn: (value: any) => void) => () => void; start: () => boolean; stop: (reason?: string) => void; destroy: () => void };
declare global {
  interface Window {
    RandomXEmbed?: { create: (options: Record<string, unknown>) => Miner; plan: (options: Record<string, unknown>) => { threads: number; memoryMiB: number; disclosure: string } };
    phantom?: { solana?: SolanaProvider; ethereum?: Provider };
    solana?: SolanaProvider;
    ethereum?: Provider;
    trustwallet?: Provider & { ethereum?: Provider; solana?: SolanaProvider };
  }
}
