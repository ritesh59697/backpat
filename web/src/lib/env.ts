import { bscTestnet, foundry } from "viem/chains";
import config from "../../app.config.json";

const env = import.meta.env;

export const chainId = Number(env.VITE_CHAIN_ID || foundry.id);
export const isLocal = chainId === foundry.id;
export const chain = isLocal ? foundry : bscTestnet;
export const rpcUrl: string = env.VITE_RPC_URL || chain.rpcUrls.default.http[0];
export const keyCheckRpcUrl: string | undefined = env.VITE_KEY_CHECK_RPC_URL || undefined;
export const dripUrl: string | undefined = env.VITE_DRIP_URL || undefined;
export const explorerUrl: string | undefined = chain.blockExplorers?.default.url;
export const repoUrl = config.repoUrl;
export const gasMarginPercent = Number(env.VITE_GAS_MARGIN_PERCENT || config.gasMarginPercent);
// Gas for one ballot and one payment, with room. Set it from measurements on the target chain.
export const gasBudget = BigInt(env.VITE_GAS_BUDGET || config.gasBudget);
// One tap on a teammate's back gives this many points. One hand print stands for the same.
export const pointsPerPat = config.pointsPerPat;
// A read permit is dated this far before "now", so the chain never sees it as starting in the future.
export const permitBackdateSeconds = config.permitBackdateSeconds;
export const defaultVotingDays = config.defaultVotingDays;
export const pollMs = config.pollSeconds * 1000;
export const receiptMs = config.receiptSeconds * 1000;
// How long each step usually takes on BSC testnet. Pay and open come from our live run. Seal comes from a fork with
// Zama's live relayer, after the encryption code learned to load early. A local chain is too quick to need it.
export const usualSeconds: Record<"seal" | "pay" | "open", number> | null = isLocal ? null : config.usualSeconds;
export const chainLabel = isLocal ? "local copy" : "BNB testnet";
