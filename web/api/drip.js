// Serverless function for the hosted demo: sends a visitor's demo wallet a little test BNB, so a
// judge needs no faucet. The amount comes from live fees. The only secret is DRIP_KEY, a testnet
// wallet that holds nothing else.
//
// Settings (all required): DRIP_KEY, DRIP_RPC_URL, DRIP_GAS_BUDGET (gas for one ballot and one
// payment, measured on testnet), DRIP_MAX_SHARE_PERCENT (most of the drip balance one top up may take),
// DRIP_PER_CALLER_MAX and DRIP_WINDOW_SECONDS (top ups allowed per connection in that window).
import { createPublicClient, createWalletClient, getAddress, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

// Best effort only: this memory lasts as long as one warm instance.
const recent = new Map();

export default async function handler(request, response) {
  if (request.method !== "POST") return response.status(405).json({ error: "Use POST." });
  const { DRIP_KEY, DRIP_RPC_URL, DRIP_GAS_BUDGET, DRIP_MAX_SHARE_PERCENT, DRIP_PER_CALLER_MAX, DRIP_WINDOW_SECONDS } = process.env;
  if (![DRIP_KEY, DRIP_RPC_URL, DRIP_GAS_BUDGET, DRIP_MAX_SHARE_PERCENT, DRIP_PER_CALLER_MAX, DRIP_WINDOW_SECONDS].every(Boolean)) {
    return response.status(503).json({ error: "The gas drip is not set up." });
  }
  const raw = request.body?.address;
  if (typeof raw !== "string" || !isAddress(raw)) return response.status(400).json({ error: "Send a wallet address." });
  const to = getAddress(raw);

  try {
    const transport = http(DRIP_RPC_URL);
    const client = createPublicClient({ chain: bscTestnet, transport });
    const drip = createWalletClient({ account: privateKeyToAccount(DRIP_KEY), chain: bscTestnet, transport });
    const [price, balance, reserve] = await Promise.all([
      client.getGasPrice(),
      client.getBalance({ address: to }),
      client.getBalance({ address: drip.account.address }),
    ]);
    const amount = price * BigInt(DRIP_GAS_BUDGET);
    if (balance >= amount) return response.status(200).json({ funded: false });
    // Only the shortfall, so a second request after one ballot does not send a whole top up again.
    const topUp = amount - balance;
    if (topUp > (reserve * BigInt(DRIP_MAX_SHARE_PERCENT)) / 100n) {
      return response.status(503).json({ error: "The gas drip is running low." });
    }
    const caller = String(request.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || "unknown";
    const since = Date.now() - Number(DRIP_WINDOW_SECONDS) * 1000;
    const sends = (recent.get(caller) ?? []).filter((time) => time > since);
    if (sends.length >= Number(DRIP_PER_CALLER_MAX)) {
      return response.status(429).json({ error: "Too many top ups from this connection. Try again later." });
    }
    recent.set(caller, [...sends, Date.now()]);
    const hash = await drip.sendTransaction({ to, value: topUp });
    await client.waitForTransactionReceipt({ hash });
    return response.status(200).json({ funded: true, hash });
  } catch (error) {
    console.error("drip failed", error);
    return response.status(502).json({ error: "The gas drip could not send right now." });
  }
}
