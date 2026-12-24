# Backpat

**Split the prize together. Nobody sees who gave what.**

**[Try it live: backpat.vercel.app](https://backpat.vercel.app)** Test money on BNB Smart Chain testnet. No wallet or account needed.

* **The problem.** Teams split a prize equally because saying out loud that somebody did more is awkward, and a public vote makes people return favours.
* **Who it is for.** A team of 3 to 5 people that won a prize, like a hackathon team.
* **What it does.** Nobody names their own share. Each teammate secretly gives 100 points to the others, and the prize pays itself out by the totals.
* **What to click.** Tap your teammates' backs until your 100 points are gone. Press **Seal my ballot**, then **Pay everyone**, then **Open my packet**. Press **Try to peek** to see a ballot refuse to open.
* **How Zama is used.** Ballots are encrypted in the browser. The contract checks, adds and pays them on BNB Smart Chain testnet while they stay encrypted (FHE). No wallet has permission to open a ballot, not even the one that sealed it.
* **Proof.** [The contract](https://testnet.bscscan.com/address/0x0E249E10b2627661E32142DBfdc9fe3204f84794), [a ballot being sealed](https://testnet.bscscan.com/tx/0x271188229e1ab360641d5421e09cc94eee02b24139d0ba8fcfbcc86c40bad048), [a team being paid](https://testnet.bscscan.com/tx/0x096ad6c8723392dd0014dff4a14e4884e1bae9952fb279d6cd39b114387bbe30), and the [full live run with times](docs/TESTNET.md#live-run).
* **Not finished.** Self reviewed, not audited. Test money only. Not tried yet with a real wallet extension. In small teams a share can still [say something about the ballots](#what-can-still-leak).

![The Backpat table: teammates seen from behind, with red hand prints for points](docs/screens/points.png)

## Would it break if the data were public?

Yes. With public points, people copy each other, return favours, and avoid giving a low number to someone's face. If teammates, the person who paid or the people who run the app could read a ballot, nobody would vote honestly. So here no wallet can read a ballot. The one thing you trust is the Zama Protocol, whose operators hold the decryption key together and follow the permissions the contract sets.

## The demo, step by step

1. Open the app. Three teammates (scripts) have already sealed their ballots. You have the last seat. No wallet or account is needed, the page makes a demo wallet for you.
2. Tap their backs (10 points a tap) or use the sliders until your 100 points are gone. Press **Seal my ballot**. This took 8 to 13 seconds on the [hosted site](docs/TESTNET.md#hosted-site).
3. Turn on **What the chain sees**. The table shows the real codes from the contract in place of your points.
4. Press **Try to peek** under a teammate. It is refused, because the permission list on the chain does not name your wallet. Peeking is a read, so it leaves no transaction.
5. Press **Pay everyone**. Usually 5 to 9 seconds. The testnet once took 29. Anyone can press it once every ballot is in, or after the deadline. Until somebody does, the prize waits in the contract.
6. Press **Open my packet**. Your wallet signs, and the number appears. This took 9 to 14 seconds straight after the payout, and about 7 seconds later on.

| A peek is refused | Your share, opened |
|---|---|
| ![Maya's ballot stays shut](docs/screens/refused.png) | ![A share of the prize, opened by its owner](docs/screens/payout.png) |

A real team presses **New table**, enters each wallet, the prize and how long voting stays open, and shares the link. With their own wallets, the person who sets it up confirms three steps. Each voter confirms one transaction, and signs one message to read their share.

## What is private and what is not

| Private (encrypted) | Public |
|---|---|
| The points you give each teammate. Nobody can open them, not even you | Prize size and the wallets on the team |
| Each share. Its owner can open it. The token's issuer could also name an observer who can. The app shows the live list, and on 23 December 2026 it was empty | Who has sealed a ballot, and when |
| The totals behind the shares | The deadline and that the team was paid |

### What can still leak

* **In a team of 3, two people who compare numbers can work out the third ballot.** In larger teams, what hides you is how many people vote.
* Turning your share into plain USDC makes the amount public.

A ballot that does not add up to 100 counts as an even split. Only its owner can check that, and the payouts show no trace of it. With fewer than three ballots no ballot is used and the prize splits equally, because a share would give a ballot away. The contract has no owner, no admin and no upgrade path. The full list is in [docs/SPEC.md](docs/SPEC.md#what-stays-private-and-what-can-leak).

## How Zama is used

| Step | On encrypted values |
|---|---|
| Ballot | Points arrive as `euint8` values with an input proof |
| Check | The sum is compared with 100 in `euint16`. A ballot that does not add up is replaced by an equal split while still encrypted |
| Totals | Additions per teammate, only when at least three ballots are sealed |
| Shares | Encrypted total times a public unit, as `euint64` |
| Payment | ERC 7984 confidential transfer of each share. What did not arrive stays owed, encrypted |

All of it is in one contract, [`contracts/src/Backpat.sol`](contracts/src/Backpat.sol). The design, the math and the edge cases are in [docs/SPEC.md](docs/SPEC.md).

## What has been tested, and where

| Where | What worked |
|---|---|
| Live BSC testnet, 23 December 2026 | Deploy, two demo tables, sealing, a refused peek, paying, opening a share with real decryption, and opening it again after a reload. We hold the wallets of the demo teammates, so we could open all four shares on both tables. They add up to the 1,200 test USDC prize. [Times and transactions](docs/TESTNET.md#live-run) |
| [Hosted site](https://backpat.vercel.app), 24 December 2026 | One full visit at a desktop width and one at a phone width, against the live testnet, with gas from the site itself. [Times and transactions](docs/TESTNET.md#hosted-site) |
| Copy (fork) of BSC testnet | The same steps up to paying, with Zama's live relayer and the [real test token](https://docs.zama.org/protocol/addresses/testnet/apps). A member the token blocks keeps their share and gets it once unblocked |
| Local test chain, where values are not really encrypted | The whole app in Chrome: a stand in browser wallet, a wallet on the wrong network, a table with too few ballots, and a refused payment that is sent again |

Not tested yet: a real wallet extension such as MetaMask, and people outside our team.

## Run it

You need [Foundry](https://getfoundry.sh) and Node 22 or newer. **This runs a local chain with stand in encryption**, good for trying the app. For real encryption use BSC testnet, below.

```sh
npm --prefix contracts install --legacy-peer-deps
npm --prefix web install
anvil --block-time 1
```

In a second terminal, from the same folder. Open the address it prints:

```sh
./scripts/local-setup.sh
npm --prefix web run dev
```

## Tests

```sh
cd contracts && forge test
```

All of these passed on 23 December 2026:

* 19 tests of the rules, the payout math and who can decrypt what, including direct permission checks.
* A random test (64 teams) that compares every share with a plain model and checks that shares add up to the prize.
* An invariant test (960 random calls) that the contract always holds exactly the prizes not yet paid.
* 10 tests from our self review, one for each finding and each idea that did not hold.
* 6 tests from our second self review. They prove the limits we wrote down, and that a ballot that does not add up leaves no trace.
* A limit test: settling a team of 5 uses 7.4M of the 20M HCU allowed per transaction, and 2.0M of 5M depth. The fork test measures the same with the real test token.

The first build takes several minutes. To play the whole app in Chrome against the local chain from "Run it":

```sh
cd web
APP_URL=<the address the app printed> VITE_RPC_URL=http://127.0.0.1:8545 npm run test:app
```

To also run the flow against the real test token on a fork of BSC testnet, set the two values from `contracts/.env.example` and run `forge test --match-contract ForkTest`. Use an RPC that keeps recent state, such as `https://bsc-testnet-rpc.publicnode.com`. The servers at bnbchain.org drop it, and the fork fails.

To check real encryption on BSC testnet without a wallet or a deployment. Zama's relayer encrypts, and the live chain checks the proof in a read only call. The second address is there because Zama's SDK checks its public keys against a contract on Sepolia:

```sh
cd web
VITE_RPC_URL=<BSC testnet RPC> VITE_KEY_CHECK_RPC_URL=<Sepolia RPC> node scripts/check-testnet.mjs
```

## Run it on BSC testnet

Settings live in `.env.testnet`, made from `testnet.env.example` on first use and ignored by git.

```sh
scripts/testnet.sh wallet   # make a wallet for test money and print its address
scripts/testnet.sh budget   # test BNB needed at the live gas price
scripts/testnet.sh deploy   # asks you to type yes
scripts/testnet.sh seed     # opens demo tables, run again for more
scripts/testnet.sh app      # the app on your computer against testnet
                            # visitors get their test BNB from web/api/drip.js
```

Faucets, gas figures and the test plan are in [docs/TESTNET.md](docs/TESTNET.md). To sign with a forge keystore instead, leave `SEED_MNEMONIC` unset and pass `--account` to `forge script`.

## What is not done

* The hosted demo has a limited number of open tables and a small gas wallet. When either runs out, the page says so.
* No outside audit. We reviewed the contract ourselves, twice, and wrote down [what we found](docs/SPEC.md#second-self-review).
* We hold the wallets of the three demo teammates.
* The app does not stop friends agreeing a deal outside it.
* The contract source is not verified on the explorer yet.

## Road to mainnet

* **Chain.** Zama is on BNB testnet today and plans BNB mainnet [for 2027](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).
* **Token.** The token address is set at deployment. The demo uses Zama's test confidential USDC. On mainnet it would be a confidential USDT or USDC.
* **Cost.** In the live run, [paying a team of 4](https://testnet.bscscan.com/tx/0x096ad6c8723392dd0014dff4a14e4884e1bae9952fb279d6cd39b114387bbe30) used 2.46M gas and [sealing a ballot](https://testnet.bscscan.com/tx/0x271188229e1ab360641d5421e09cc94eee02b24139d0ba8fcfbcc86c40bad048) 0.84M. Zama's own fees on BNB mainnet are not known to us yet.
* **Library.** BSC support is in `@fhevm/solidity` 0.14.9, which npm still tags `next`. We wait for a stable release.
* **Review.** An outside audit before any real money.

## Design

The look comes from the name: a pat on the back is felt, not seen, so everyone is drawn from behind. See the [brand kit](docs/BRAND.md) and the [sites we measured first](docs/REFERENCES.md). All pictures are drawn in code for this project.
