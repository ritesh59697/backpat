// Copies ABIs and deployed addresses from ../contracts into src/generated, so neither is typed by hand.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const contracts = join(root, "../contracts");
const abiOf = (file, name) => JSON.parse(readFileSync(join(contracts, "out", file, `${name}.json`), "utf8")).abi;

const deployments = {};
const dir = join(contracts, "deployments");
if (existsSync(dir)) {
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(join(dir, file), "utf8"));
    deployments[d.chainId] = d;
  }
}

mkdirSync(join(root, "src/generated"), { recursive: true });
writeFileSync(
  join(root, "src/generated/contracts.json"),
  JSON.stringify(
    {
      app: abiOf("Backpat.sol", "Backpat"),
      token: abiOf("MockTokens.sol", "MockConfidentialUSDC"),
      underlying: abiOf("MockTokens.sol", "MockUSDC"),
      deployments,
    },
    null,
    1,
  ),
);
// The seed script lists its demo tables here.
const demoFile = join(root, "src/generated/demo.json");
if (!existsSync(demoFile)) writeFileSync(demoFile, "{}");
console.log(`synced deployments for chain ids: ${Object.keys(deployments).join(", ") || "none"}`);
