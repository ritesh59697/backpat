// Plays the app in Chrome against a local chain, the way people would. Needs a running node with
// scripts/local-setup.sh on it and the app open on APP_URL.
//   APP_URL=http://localhost:5198 VITE_RPC_URL=http://127.0.0.1:8545 npm run test:app
// The browser wallet is a stand in: it speaks the same interface as a wallet extension
// (EIP 1193), asks before it signs, and passes signing to the local node's own accounts.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { createPublicClient, createWalletClient, formatUnits, http, numberToHex } from "viem";
import { foundry } from "viem/chains";

const { APP_URL, VITE_RPC_URL } = process.env;
if (!APP_URL || !VITE_RPC_URL) throw new Error("Set APP_URL and VITE_RPC_URL.");
await fetch(APP_URL).catch(() => {
  throw new Error(`Nothing answers on ${APP_URL}. Start the app first.`);
});
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const contracts = json("../src/generated/contracts.json");
const app = { address: contracts.deployments[foundry.id].app, abi: contracts.app };
const chain = createPublicClient({ chain: foundry, transport: http(VITE_RPC_URL) });
if ((await chain.getChainId()) !== foundry.id) throw new Error("This test only runs on a local chain.");
const rpc = (method, params = []) => chain.request({ method, params });
const accounts = await rpc("eth_accounts");
const read = (functionName, args = [], on = app) => chain.readContract({ ...on, functionName, args });
const PRIZE = 1200;

let failures = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", label, detail);
};
const browser = await chromium.launch({ channel: "chrome" });

/** A clean browser with a wallet in it. `on` is the network the wallet starts on. */
async function person(account, { on = numberToHex(foundry.id), width = 1280, height = 860 } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  const wallet = { chain: on, asked: [], refuseNext: false };
  await context.exposeFunction("askWallet", async (method, params) => {
    wallet.asked.push(method);
    const refuse = { error: { code: 4001, message: "User rejected the request." } };
    if (method === "eth_chainId") return { result: wallet.chain };
    if (method === "wallet_switchEthereumChain") return (wallet.chain = params[0].chainId), { result: null };
    if (["eth_sendTransaction", "eth_signTypedData_v4"].includes(method) && wallet.refuseNext) return (wallet.refuseNext = false), refuse;
    try {
      return { result: await rpc(method, params) };
    } catch (e) {
      return { error: { code: e.code ?? -32000, message: e.shortMessage ?? e.message } };
    }
  });
  await context.addInitScript((address) => {
    const handlers = {};
    window.ethereum = {
      on: (name, f) => (handlers[name] ??= []).push(f),
      removeListener: (name, f) => (handlers[name] = (handlers[name] ?? []).filter((g) => g !== f)),
      request: async ({ method, params }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
        const { result, error } = await window.askWallet(method, params ?? []);
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        if (method === "wallet_switchEthereumChain") (handlers.chainChanged ?? []).forEach((f) => f(params[0].chainId));
        return result;
      },
    };
  }, account);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  return { page, wallet, account };
}

async function createTable({ page, wallet }, members, days, { refuseOnce = false, wrongNetwork = false } = {}) {
  await page.goto(`${APP_URL}/#/new`);
  await page.waitForSelector("#wallet0");
  for (let i = 0; i < members.length; i++) {
    if (!(await page.locator(`#wallet${i}`).count())) await page.click("text=Add a teammate");
    await page.fill(`#wallet${i}`, members[i]);
  }
  await page.locator(".money input").nth(0).fill(String(PRIZE));
  await page.locator(".money input").nth(1).fill(String(days));
  await page.click("text=Set the table");
  if (wrongNetwork) {
    await page.waitForSelector("text=Your wallet is on another network");
    check("a wallet on another network is told so, and nothing is sent", !wallet.asked.includes("eth_sendTransaction"));
    await page.click("text=/^Switch to/");
    if (refuseOnce) wallet.refuseNext = true;
    await page.click("text=Set the table");
  }
  if (refuseOnce) {
    await page.waitForSelector("text=You said no in your wallet. Nothing was sent.");
    check("saying no in the wallet gives a plain sentence", true);
    await page.click("text=Set the table");
  }
  await page.waitForSelector("text=The table is set");
  return page.locator(".link-text").textContent();
}

/** Opens the link in a fresh page, so the wallet has to be connected again. */
async function sitDown({ page }, link) {
  await page.goto("about:blank");
  await page.goto(link);
  await page.click("text=Connect my wallet");
}

async function vote({ page }, link, first) {
  await sitDown({ page }, link);
  const sliders = page.locator("input[type=range]");
  await sliders.first().waitFor();
  await sliders.nth(0).fill(String(first));
  await sliders.nth(1).fill(String(100 - first));
  await page.click("text=Seal my ballot");
  await page.waitForSelector("text=/Waiting for|Every ballot is sealed/");
}

const amount = async (page) => Number((await page.locator(".amount strong").textContent()).replace(/,/g, ""));
async function open({ page }) {
  await page.click("text=Open my packet");
  await page.locator(".row.opened, .floor .error").or(page.getByText("did not arrive")).first().waitFor();
}

/** What a visitor without a wallet meets first, on a computer and on a phone. */
async function firstScreen() {
  // One after the other. Two visitors at once can pick the same seat, and then one is given a fresh table.
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const at = `at ${width}px`;
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    page.setDefaultTimeout(15000);
    await page.goto(APP_URL);
    const seal = page.getByRole("button", { name: "Seal my ballot" });
    await seal.waitFor();
    const tables = json("../src/generated/demo.json")[foundry.id].tables;
    const { prize } = await read("getSplit", [BigInt(tables[0])]);
    const token = { address: await read("token"), abi: contracts.token };
    const underlying = { address: await read("underlying"), abi: contracts.underlying };
    const [rate, decimals] = await Promise.all([read("rate", [], token), read("decimals", [], underlying)]);
    const words = `${Number(formatUnits(prize * rate, decimals)).toLocaleString("en-US")} test USDC`;
    check(`the prize on the chain is on the first screen ${at}`, (await page.locator(".intro").innerText()).includes(words), words);
    const inSight = async () => {
      const box = await seal.boundingBox();
      return box.y >= 0 && box.y + box.height <= height && (await page.evaluate(() => scrollY)) === 0;
    };
    check(`the seal button is in sight before anything is given ${at}`, await inSight());
    const state = () => seal.evaluate((b) => [b.getAttribute("aria-disabled"), document.getElementById(b.getAttribute("aria-describedby"))?.textContent].join(", "));
    check(`a screen reader hears that it waits, and why ${at}`, (await state()) === "true, 100 points left", await state());
    await seal.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    check(`pressing it early does nothing ${at}`, (await state()) === "true, 100 points left");
    const pat = page.getByRole("button", { name: /^Pat Maya/ });
    await pat.focus();
    for (let i = 0; i < 9; i++) await page.keyboard.press("Enter");
    check(`the points left count down ${at}`, (await state()) === "true, 10 points left", await state());
    await page.keyboard.press("Enter");
    check(`with all 100 given it is ready, and still in sight ${at}`, (await state()) === "false, " && (await inSight()), await state());
    check(`no sideways scroll ${at}`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await seal.focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector("text=Every ballot is sealed");
    check(`the keyboard alone can seal ${at}`, true);
  }
}

async function wholeFlow() {
  const team = [];
  for (const [i, on] of [[4, "0x1"], [5], [6]].entries()) team.push(await person(accounts[on[0]], { on: on[1], width: i === 1 ? 390 : 1280 }));
  const link = await createTable(team[0], team.map((p) => p.account), 1, { wrongNetwork: true, refuseOnce: true });
  for (const [i, first] of [70, 60, 45].entries()) await vote(team[i], link, first);
  await team[2].page.click("text=Pay everyone");
  await team[2].page.waitForSelector("text=Payday");
  const got = [];
  for (const p of team) {
    if (p !== team[2]) await sitDown(p, link);
    await open(p);
    got.push(await amount(p.page));
  }
  // Points: 60 + 45, 70 + 55, 30 + 40 out of 300.
  check("three browser wallets vote, pay and open the right shares", String(got) === "420,500,280", got.join(" + "));
  await team[1].page.locator("text=Try to peek").first().click();
  await team[1].page.waitForSelector("text=stays shut");
  check("a browser wallet cannot peek at a teammate", true);
  check("no sideways scroll at 390px", await team[1].page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function tooFew() {
  const team = [];
  for (const i of [1, 2, 3]) team.push(await person(accounts[i]));
  const link = await createTable(team[0], team.map((p) => p.account), 0.04);
  await vote(team[0], link, 100);
  await vote(team[1], link, 100);
  const early = await team[0].page.locator(".floor").innerText();
  check("while waiting it says what happens with too few ballots", /fewer than 3 ballots/.test(early));
  await rpc("evm_increaseTime", [3600]);
  await team[0].page.waitForSelector("text=Too few ballots, so it splits equally");
  await team[0].page.click("text=Pay everyone");
  await team[0].page.waitForSelector("text=Payday");
  const got = [];
  for (const p of team) {
    if (p !== team[0]) await sitDown(p, link);
    await open(p);
    got.push(await amount(p.page));
  }
  check("two ballots of three: an equal split", String(got) === "400,400,400", got.join(" + "));
  const why = await team[0].page.locator(".row.opened").innerText();
  check("and the page says why", why.includes("Too few ballots were sealed"));
  check("and does not claim the ballot was counted", why.includes("no ballot was counted") && !why.includes("and was counted"));
}

async function refusedPayment() {
  // Give the local token a refusal switch. Same storage, and the new code is only on this node.
  const token = await read("token");
  const original = await rpc("eth_getCode", [token, "latest"]);
  const mock = json("../../contracts/out/MockTokens.sol/HostileConfidentialUSDC.json");
  const owner = createWalletClient({ account: accounts[0], chain: foundry, transport: http(VITE_RPC_URL) });
  const hash = await owner.deployContract({ abi: mock.abi, bytecode: mock.bytecode.object, args: [await read("underlying")] });
  const { contractAddress } = await chain.waitForTransactionReceipt({ hash });
  await rpc("anvil_setCode", [token, await rpc("eth_getCode", [contractAddress, "latest"])]);
  const refuse = async (who) =>
    chain.waitForTransactionReceipt({ hash: await owner.writeContract({ address: token, abi: mock.abi, functionName: "setRefused", args: [who] }) });
  try {
    const team = [];
    for (const i of [7, 8, 9]) team.push(await person(accounts[i]));
    const link = await createTable(team[0], team.map((p) => p.account), 1);
    for (const p of team) await vote(p, link, 50);
    await refuse(team[1].account);
    await team[2].page.click("text=Pay everyone");
    await team[2].page.waitForSelector("text=Payday");
    check("the table shows the refused seat", (await team[2].page.locator(".bench").innerText()).includes("Not paid yet"));
    await open(team[2]);
    check("the others are paid", (await amount(team[2].page)) === 400);
    const { page } = team[1];
    await sitDown(team[1], link);
    check("the refused member is told the share is safe", (await page.locator(".floor").innerText()).includes("Your share is safe in the contract"));
    await open(team[1]);
    check("and sees what is held", (await page.locator(".floor").innerText()).includes("400 test USDC did not arrive"));
    await page.click("text=Send it again");
    await page.waitForSelector(".floor .error");
    check("a second refusal gives a plain sentence", (await page.locator(".floor .error").innerText()).startsWith("The token refused again"));
    await refuse("0x0000000000000000000000000000000000000000");
    await page.click("text=Send it again");
    await page.waitForSelector(".row.opened");
    check("once the token accepts, the share arrives in full", (await amount(page)) === 400);
    check("the seat now shows as paid", !(await page.locator(".bench").innerText()).includes("Not paid yet"));
  } finally {
    await rpc("anvil_setCode", [token, original]);
  }
}

const started = Date.now();
for (const job of [firstScreen, wholeFlow, tooFew, refusedPayment]) {
  const begin = Date.now();
  try {
    await job();
  } catch (e) {
    check(job.name, false, String(e.message).replace(/\s+/g, " ").slice(0, 300));
    for (const context of browser.contexts()) for (const page of context.pages()) console.log("     page said:", (await page.locator(".floor").innerText({ timeout: 1000 }).catch(() => "")).replace(/\s+/g, " ").slice(0, 160));
  }
  for (const context of browser.contexts()) await context.close();
  console.log(`     ${job.name} took ${Math.round((Date.now() - begin) / 1000)}s`);
}
await browser.close();
console.log(failures ? `${failures} failed` : "all passed", `in ${Math.round((Date.now() - started) / 1000)}s`);
process.exit(failures ? 1 : 0);
