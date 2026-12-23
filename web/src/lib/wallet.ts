// Two ways to sign: a throwaway demo wallet kept in this browser, or an injected wallet.
import { type Address, createPublicClient, createWalletClient, custom, type EIP1193Provider, http, parseEther, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { chain, chainId, dripUrl, gasBudget, isLocal, receiptMs, rpcUrl } from "./env";

// Reads made at the same moment travel together, so a page with many demo tables stays quick and polite to the RPC.
export const publicClient = createPublicClient({ chain, transport: http(rpcUrl), pollingInterval: receiptMs, batch: { multicall: true } });

export type Session = { kind: "demo" | "injected"; address: Address; client: WalletClient; provider?: EIP1193Provider };

const KEY = `backpat.demo-key.${chainId}`;
const injected = () => (window as { ethereum?: EIP1193Provider }).ethereum;
export const hasInjected = () => Boolean(injected());

export function demoSession(): Session {
  let key: `0x${string}` | null = null;
  try {
    key = localStorage.getItem(KEY) as `0x${string}` | null;
  } catch {
    /* storage unavailable: the wallet lasts until reload */
  }
  if (!key) {
    key = generatePrivateKey();
    try {
      localStorage.setItem(KEY, key);
    } catch {
      /* same as above */
    }
  }
  const account = privateKeyToAccount(key);
  return { kind: "demo", address: account.address, client: createWalletClient({ account, chain, transport: http(rpcUrl) }) };
}

export const hasDemoKey = () => {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
};

export async function injectedSession(): Promise<Session> {
  const provider = injected();
  if (!provider) throw new Error("There is no wallet in this browser.");
  const [address] = (await provider.request({ method: "eth_requestAccounts" })) as Address[];
  if (!address) throw new Error("The wallet did not share an account.");
  return { kind: "injected", address, client: createWalletClient({ account: address, chain, transport: custom(provider) }), provider };
}

/** A demo wallet is always on the right chain. A browser wallet may not be. */
export async function onRightChain(session: Session): Promise<boolean> {
  if (session.kind === "demo") return true;
  return (await session.client.getChainId()) === chain.id;
}

export async function switchChain(session: Session): Promise<void> {
  try {
    await session.client.switchChain({ id: chain.id });
  } catch {
    // The wallet may not know this chain yet.
    await session.client.addChain({ chain });
    await session.client.switchChain({ id: chain.id });
  }
}

/** Calls back when the person changes account or network in their wallet. */
export function watchWallet(session: Session, changed: () => void): () => void {
  const provider = session.provider;
  if (!provider?.on) return () => {};
  provider.on("accountsChanged", changed);
  provider.on("chainChanged", changed);
  return () => {
    provider.removeListener("accountsChanged", changed);
    provider.removeListener("chainChanged", changed);
  };
}

/** Makes sure the wallet can pay gas. Local nodes are topped up directly, testnet asks the drip. */
export async function ensureGas(address: Address): Promise<void> {
  const balance = await publicClient.getBalance({ address });
  const price = await publicClient.getGasPrice();
  // Enough for a ballot and a payment with room to spare.
  const need = price * gasBudget;
  if (balance >= need) return;
  if (isLocal) {
    await publicClient.request({ method: "anvil_setBalance" as never, params: [address, `0x${parseEther("1").toString(16)}`] as never });
    return;
  }
  if (!dripUrl) throw new Error("This wallet needs a little test BNB for gas. Use the BNB testnet faucet, then try again.");
  const res = await fetch(dripUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
  if (!res.ok) throw new Error("The gas drip is empty or busy. Use the BNB testnet faucet, then try again.");
}
