// Sets up demo tables: a funded prize, three teammates who have already sealed their ballots,
// and one open seat for the visitor. The teammates are scripts, and the app says so.
// Their ballots are random and are never printed or stored.
//
// Local:  node scripts/seed.mjs            (uses anvil's unlocked accounts)
// Public: SEED_MNEMONIC=... node scripts/seed.mjs
import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { cleartext, memoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as fheBscTestnet, hardhat as fheLocal, sepolia as fheSepolia } from "@zama-fhe/sdk/chains";
import { createPublicClient, createWalletClient, http, parseUnits, zeroAddress } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { bscTestnet, foundry } from "viem/chains";
import { localChain } from "../src/lib/local-chain.mjs";
import { gasWithMargin } from "../src/lib/gas.mjs";

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const demo = json("./demo-table.json");
const config = json("../app.config.json");
const contracts = json("../src/generated/contracts.json");

const chainId = Number(process.env.VITE_CHAIN_ID);
const rpcUrl = process.env.VITE_RPC_URL;
if (!chainId || !rpcUrl) throw new Error("Set VITE_CHAIN_ID and VITE_RPC_URL (see .env.example).");
const deployment = contracts.deployments[chainId];
if (!deployment) throw new Error(`No deployment for chain ${chainId}. Deploy first, then run scripts/sync.mjs.`);

const local = chainId === foundry.id;
const chain = local ? foundry : bscTestnet;
const transport = http(rpcUrl);
const publicClient = createPublicClient({ chain, transport });
const seats = demo.teammates.length;
// SEED_TABLES opens fewer (or more) tables than demo-table.json says, so a first run can stay small.
const tables = Number(process.env.SEED_TABLES || demo.tables);
if (!Number.isInteger(tables) || tables < 1) throw new Error("SEED_TABLES must be a whole number above 0.");

let accounts;
if (local) {
  accounts = (await publicClient.request({ method: "eth_accounts" })).slice(0, seats + 1);
} else {
  if (!process.env.SEED_MNEMONIC) throw new Error("Set SEED_MNEMONIC to a funded test wallet.");
  accounts = Array.from({ length: seats + 1 }, (_, i) =>
    mnemonicToAccount(process.env.SEED_MNEMONIC, { addressIndex: i }),
  );
}
const [funder, ...bots] = accounts;
const addressOf = (a) => (typeof a === "string" ? a : a.address);
const wallet = (account) => createWalletClient({ account, chain, transport });

const fheChain = local
  ? await localChain(publicClient, fheLocal, rpcUrl)
  : {
      ...fheBscTestnet,
      network: rpcUrl,
      ...(process.env.VITE_KEY_CHECK_RPC_URL
        ? { keyVerification: { chain: { ...fheSepolia, network: process.env.VITE_KEY_CHECK_RPC_URL } } }
        : {}),
    };
const sdk = new ZamaSDK(
  createConfig({
    chains: [fheChain],
    publicClient,
    // The SDK asks for a wallet. Encrypting signs nothing, each bot sends its own ballot below.
    walletClient: wallet(funder),
    storage: memoryStorage,
    relayers: { [fheChain.id]: local ? cleartext() : (await import("@zama-fhe/sdk/node")).node() },
  }),
);

async function send(account, request) {
  const margin = Number(process.env.VITE_GAS_MARGIN_PERCENT || config.gasMarginPercent);
  const gas = await gasWithMargin(publicClient, { ...request, account }, margin);
  const hash = await wallet(account).writeContract({ ...request, gas });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${request.functionName} failed: ${hash}`);
  return receipt;
}

const read = (address, abi, functionName, args = []) =>
  publicClient.readContract({ address, abi, functionName, args });

const app = { address: deployment.app, abi: contracts.app };
const tokenAddress = await read(app.address, app.abi, "token");
const underlying = { address: await read(app.address, app.abi, "underlying"), abi: contracts.underlying };
const points = Number(await read(app.address, app.abi, "points"));
const decimals = await read(underlying.address, underlying.abi, "decimals");
const prize = parseUnits(demo.prize, decimals);
const n = seats + 1;

// Gas for the teammates, sized from the live gas price, only when they are short.
if (!local) {
  const fees = await publicClient.estimateFeesPerGas();
  const price = fees.maxFeePerGas ?? (await publicClient.getGasPrice());
  const ballotGas = BigInt(process.env.BALLOT_GAS_BUDGET || config.seedBallotGasBudget);
  const need = price * ballotGas * BigInt(tables);
  for (const bot of bots) {
    if ((await publicClient.getBalance({ address: bot.address })) < need) {
      const hash = await wallet(funder).sendTransaction({ to: bot.address, value: need });
      await publicClient.waitForTransactionReceipt({ hash });
    }
  }
}

/** `points` split into `parts` random whole numbers. */
function randomBallot(parts) {
  const cuts = Array.from({ length: parts - 1 }, () => randomInt(points + 1)).sort((a, b) => a - b);
  return [...cuts, points].map((cut, i) => cut - (i === 0 ? 0 : cuts[i - 1]));
}

const total = prize * BigInt(tables);
await send(funder, { ...underlying, functionName: "mint", args: [addressOf(funder), total] });
await send(funder, { ...underlying, functionName: "approve", args: [app.address, total] });

// The app shows only tables listed here, so a stranger cannot pass one off as ours.
const demoFile = new URL("../src/generated/demo.json", import.meta.url);
const listed = existsSync(demoFile) ? JSON.parse(readFileSync(demoFile, "utf8")) : {};
if (listed[chainId]?.app !== app.address) listed[chainId] = { app: app.address, tables: [] };
// A restarted local chain deploys to the same address, so old ids can outlive their tables. Drop those.
const count = await read(app.address, app.abi, "splitCount");
listed[chainId].tables = [...new Set(listed[chainId].tables)].filter((id) => BigInt(id) < count);
writeFileSync(demoFile, JSON.stringify(listed, null, 1));

for (let table = 0; table < tables; table++) {
  const id = await read(app.address, app.abi, "splitCount");
  const { timestamp } = await publicClient.getBlock();
  const deadline = timestamp + BigInt(demo.openForDays * 24 * 60 * 60);
  const roster = [...bots.map(addressOf), zeroAddress];
  await send(funder, { ...app, functionName: "createSplit", args: [roster, prize, deadline] });
  for (let seat = 0; seat < seats; seat++) {
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: randomBallot(n - 1).map((value) => ({ value: BigInt(value), type: "euint8" })),
      contractAddress: app.address,
      userAddress: addressOf(bots[seat]),
    });
    await send(bots[seat], { ...app, functionName: "castBallot", args: [id, BigInt(seat), encryptedValues, inputProof] });
  }
  listed[chainId].tables.push(String(id));
  writeFileSync(demoFile, JSON.stringify(listed, null, 1));
  console.log(`table ${id} is ready (token ${tokenAddress})`);
}
sdk.terminate?.();
// On a public chain the SDK worker pool would otherwise keep Node running.
process.exit(0);
