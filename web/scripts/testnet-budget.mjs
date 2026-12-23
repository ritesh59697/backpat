// Says how much test BNB a testnet run needs at the live gas price, and what the test wallet holds.
// Gas amounts come from testnet-gas.json, measured on a fork of BSC testnet. Sends nothing.
//
//   scripts/testnet.sh budget               (or: node scripts/testnet-budget.mjs)
//   VISITORS=200 scripts/testnet.sh budget
import { readFileSync } from "node:fs";
import { createPublicClient, formatEther, http } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const used = json("../testnet-gas.json");
const demo = json("./demo-table.json");
const config = json("../app.config.json");

const rpcUrl = process.env.VITE_RPC_URL;
if (!rpcUrl) throw new Error("Set VITE_RPC_URL.");
const client = createPublicClient({ chain: bscTestnet, transport: http(rpcUrl) });
const price = await client.getGasPrice();
const visitors = Number(process.env.VISITORS || used.visitorsToPlanFor);
// Each visitor uses up one demo table.
const tables = Number(process.env.TABLES || used.tablesToPlanFor);
const drip = Number(process.env.DRIP_GAS_BUDGET || config.gasBudget);

const rows = [
  ["Deploy the contract", used.deploy],
  [`Open ${tables} demo tables`, used.seedTable * tables],
  // seed.mjs lends each scripted teammate enough for one run. What they do not spend stays with them.
  ["Held by the teammates", config.seedBallotGasBudget * tables * demo.teammates.length],
  // One top up before sealing, then one for what sealing used before paying.
  [`Gas for ${visitors} visitors`, (drip + used.castBallot + 2 * used.transfer) * visitors],
];
let total = 0n;
console.log(`gas price now: ${Number(price) / 1e9} gwei`);
for (const [label, gas] of rows) {
  const cost = price * BigInt(Math.ceil(gas));
  total += cost;
  console.log(`${label.padEnd(28)} ${formatEther(cost)} tBNB`);
}
console.log(`${"Total".padEnd(28)} ${formatEther(total)} tBNB`);

if (process.env.SEED_MNEMONIC) {
  const { address } = mnemonicToAccount(process.env.SEED_MNEMONIC);
  const balance = await client.getBalance({ address });
  console.log(`test wallet ${address} holds ${formatEther(balance)} tBNB: ${balance >= total ? "enough" : "not enough yet"}`);
}
