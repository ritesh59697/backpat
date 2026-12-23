// The wallet that pays visitors' gas on the hosted site (DRIP_KEY in web/api/drip.js).
// It has its own key, so the test wallet's phrase never goes online. Prints addresses only, never a key.
// Run by "scripts/testnet.sh gas-wallet", which asks before each step.
//
//   node scripts/gas-wallet.mjs make <env file>            a new key, kept if there already is one
//   node scripts/gas-wallet.mjs show <env file> <amount>   who pays whom, and what each wallet holds
//   node scripts/gas-wallet.mjs send <env file> <amount>   brings the gas wallet up to that amount
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { createPublicClient, createWalletClient, formatEther, http, parseEther } from "viem";
import { generatePrivateKey, mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const [step, path, amountText] = process.argv.slice(2);
const file = resolve(path ?? "");
const line = /^DRIP_KEY=(0x[0-9a-fA-F]{64})$/m;
const saved = () => (existsSync(file) ? readFileSync(file, "utf8").match(line)?.[1] : undefined);

if (step === "make") {
  // Refuses a file that git would pick up.
  try {
    execFileSync("git", ["check-ignore", "-q", basename(file)], { cwd: dirname(file) });
  } catch {
    throw new Error(`${file} is not git ignored, so no wallet was made.`);
  }
  if (!saved()) {
    // "wx" never writes over a file that is already there.
    writeFileSync(file, `# Pays visitors' gas on BSC testnet. Test money only. Never share or commit it.\nDRIP_KEY=${generatePrivateKey()}\n`, { mode: 0o600, flag: "wx" });
  }
  chmodSync(file, 0o600);
  console.log(`gas wallet ${privateKeyToAccount(saved()).address}`);
} else if (step === "show" || step === "send") {
  const key = saved();
  if (!key) throw new Error("There is no gas wallet yet.");
  const target = parseEther(amountText ?? "");
  if (target <= 0n) throw new Error("The amount must be above 0.");
  const { BSC_TESTNET_RPC_URL, SEED_MNEMONIC } = process.env;
  const transport = http(BSC_TESTNET_RPC_URL);
  const client = createPublicClient({ chain: bscTestnet, transport });
  if ((await client.getChainId()) !== bscTestnet.id) throw new Error(`The RPC is not ${bscTestnet.name}.`);
  const from = mnemonicToAccount(SEED_MNEMONIC);
  const to = privateKeyToAccount(key).address;
  const holds = (address) => client.getBalance({ address });
  const [has, held] = await Promise.all([holds(from.address), holds(to)]);
  const value = target - held;
  if (value <= 0n) {
    console.log(`The gas wallet ${to} already holds ${formatEther(held)} test BNB. Nothing to send.`);
    process.exit(3);
  }
  if (step === "show") {
    console.log(`Network  ${bscTestnet.name}, chain ${bscTestnet.id}, test money only`);
    console.log(`Amount   ${formatEther(value)} test BNB`);
    console.log(`From     ${from.address}  test wallet, holds ${formatEther(has)}`);
    console.log(`To       ${to}  gas wallet, holds ${formatEther(held)}`);
  } else {
    const hash = await createWalletClient({ account: from, chain: bscTestnet, transport }).sendTransaction({ to, value });
    console.log(`sent ${hash}`);
    const { status } = await client.waitForTransactionReceipt({ hash });
    if (status !== "success") throw new Error("The transfer failed on the chain.");
    console.log(`gas wallet ${to} now holds ${formatEther(await holds(to))} test BNB`);
  }
} else {
  throw new Error("Say make, show or send.");
}
