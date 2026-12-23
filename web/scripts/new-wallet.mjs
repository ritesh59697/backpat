// Makes a wallet for test money and stores its phrase in a git ignored env file.
// Prints the address only, never the phrase. Keeps a wallet that is already there.
//
//   node scripts/new-wallet.mjs <env file>
import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { english, generateMnemonic, mnemonicToAccount } from "viem/accounts";

const file = resolve(process.argv[2] ?? "");
const text = readFileSync(file, "utf8");
// Refuses a file that git would pick up.
try {
  execFileSync("git", ["check-ignore", "-q", basename(file)], { cwd: dirname(file) });
} catch {
  throw new Error(`${file} is not git ignored, so no wallet was written.`);
}
const line = /^SEED_MNEMONIC=(.*)$/m;
const current = text.match(line)?.[1].trim().replace(/^"|"$/g, "");
if (current) {
  console.log(`${mnemonicToAccount(current).address} (already there)`);
} else {
  const phrase = generateMnemonic(english);
  const entry = `SEED_MNEMONIC="${phrase}"`;
  writeFileSync(file, line.test(text) ? text.replace(line, () => entry) : `${text}\n${entry}\n`);
  chmodSync(file, 0o600);
  console.log(mnemonicToAccount(phrase).address);
}
