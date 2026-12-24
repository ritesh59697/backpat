# Testnet run

BSC testnet, chain 97, test money only. Rehearsed on a fork of the testnet, then run on the live chain on 23 December 2026. Results are under Live run.

## Steps

```sh
scripts/testnet.sh wallet   # make a wallet for test money and print its address
scripts/testnet.sh budget   # test BNB needed now, and what the wallet holds
scripts/testnet.sh deploy   # asks you to type yes
scripts/testnet.sh seed     # asks you to type yes, opens demo tables, run again for more
scripts/testnet.sh app      # asks you to type yes, then http://localhost:5197 with a local gas drip
```

Settings live in `.env.testnet`, made from `testnet.env.example` on first use. Git ignores it.

## Test BNB

Gas used, measured on the fork on 22 December 2026:

| Action | Gas |
| --- | --- |
| Deploy | 2.06M |
| Open one demo table with three sealed ballots | 2.93M |
| Seal one ballot | 0.82M |
| Pay a team of four | 2.54M |

At the 0.1 gwei gas price of that day, deploy, 30 tables and 30 visitors need about 0.04 tBNB. One faucet claim of 0.3 tBNB covers it about seven times. If the price rose to 1 gwei it would need about 0.41 tBNB.

## Faucets

Their pages loaded on 22 December 2026. No claim has been made from them.

| Faucet | Gives | Condition |
| --- | --- | --- |
| [BNB Chain](https://www.bnbchain.org/en/testnet-faucet) | 0.3 tBNB a day | The claiming wallet needs 0.002 BNB on BSC mainnet |
| [BNB Chain Discord or Telegram bot](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/) | up to 0.3 tBNB a day | No balance condition stated |
| [QuickNode](https://faucet.quicknode.com/binance-smart-chain/bnb-testnet) | amount shown after you enter an address, every 12 hours | A small mainnet balance |
| [Chainstack](https://faucet.chainstack.com/bnb-testnet-faucet) | up to 0.5 tBNB a day | 0.08 ETH on Ethereum mainnet and a Chainstack API key |

## Test plan

Do every run twice: at 1280 wide and at 375 wide. Each run uses one demo table. A failed step shows a plain sentence on the page and the real cause in the browser console.

| Step | What must happen | Time on the fork |
| --- | --- | --- |
| 1. Open the app | A table with three sealed teammates and one free seat | under 5 s |
| 2. Give 100 points and seal | "Every ballot is sealed". The demo wallet got its gas from the drip | about 20 s |
| 3. Try to peek | "stays shut" | 1 to 6 s |
| 4. Pay everyone | "Open my packet" appears | about 30 s, where every read is fetched from a remote node |
| 5. Wait 30 s, then open the packet | Your share appears. Check it against the points you got | opening needs the live chain |
| 6. Reload and open again | The same share | opening needs the live chain |

Then three more runs:

1. **No peek at all.** Seal, pay, open. The first permission is asked for at opening.
2. **Device clock 10 minutes fast.** Set only the browser's clock (Playwright `page.clock`), then seal, pay, open.
3. **Outsider.** Try to open a teammate's ballot and share. Both must be refused.

Record the real time of steps 2, 4 and 5. If a wait goes past 10 seconds, check that the page says what it is doing.

## The current contract

[`0x0E249E10b2627661E32142DBfdc9fe3204f84794`](https://testnet.bscscan.com/address/0x0E249E10b2627661E32142DBfdc9fe3204f84794), deployed on 23 December 2026 in [transaction](https://testnet.bscscan.com/tx/0xe724c14bb18358698e1d7343febc01579177fc4fdfdfeae8e340d4fc5a87120c). It replaces the [first version](#first-version-of-the-contract). The only change is how a ballot that does not add up to 100 is replaced, see the [second self review](SPEC.md#second-self-review).

We compared the code on the chain with our own build of `contracts/src/Backpat.sol`. Apart from the settings given at deployment, every byte is the same. The settings were read back from the chain: 100 points, 3 to 5 members, 90 days at most, and Zama's test confidential USDC. The source is not verified on the explorer yet.

## Live run

23 December 2026, on the current contract. Headless Chrome on our own computer, the app served locally, BSC testnet and Zama's testnet relayer. One run at each width.

| Step | 1280 wide | 390 wide, no peek |
| --- | --- | --- |
| Open the app | 1.8 s | 1.8 s |
| Seal the ballot | 8.5 s | 8.6 s |
| Peek at a ballot, refused | 1.5 s | not run |
| Pay everyone | 4.7 s | 4.8 s |
| Peek at a share, refused | 1.0 s | not run |
| Open the share, straight after the payout | 13.9 s | 11.6 s |
| **From opening the page to seeing the share** | **38.8 s** | **34.0 s** |
| Reload and open again, same share | 6.4 s | 6.6 s |
| Share shown | 696 of 1,200 test USDC | 168 of 1,200 test USDC |
| Seal | [transaction](https://testnet.bscscan.com/tx/0x271188229e1ab360641d5421e09cc94eee02b24139d0ba8fcfbcc86c40bad048) | [transaction](https://testnet.bscscan.com/tx/0x7c57f17b577b2020566c5223fefefb311ac3e177d0e4122f5a400df526552446) |
| Pay | [transaction](https://testnet.bscscan.com/tx/0x096ad6c8723392dd0014dff4a14e4884e1bae9952fb279d6cd39b114387bbe30) | [transaction](https://testnet.bscscan.com/tx/0x06c93e6984ada0784d2d956acc16ebd7a4714f9cee8d24b627383ecb1ca21f1d) |

A script did the clicking, and gave its 100 points in about 7 seconds. A person will take longer there. The rest is waiting time, and the page says what it is doing the whole time. No side scroll at either width and no errors in the browser.

Opening the share is the longest wait. Later on it takes about 6 seconds. The app now says 12 seconds, because it said 6 during this run.

Checked from a script on both paid tables:

* An outsider could open neither a ballot nor a share.
* Neither the sender nor the receiver of a ballot could open it.
* A teammate could not open another share.
* The chain's permission list names the contract for the ballot checked, and none of the four seats or the outsider.
* The three teammates opened their own shares. With the visitor's share they add up to exactly 1,200.

The refusals come from Zama's SDK reading the permission list on chain. We did not send a forged request straight to Zama's service.

Not run on the live chain: a browser wallet, a table with too few ballots, a refused payment. All three passed on a local chain the same day (`web/test/app.mjs`), with a stand in for the browser wallet. A member blocked by the real test token was tested on a fork (`contracts/test/Fork.t.sol`): the share stays owed, and arrives after the block is lifted.

Test BNB spent on this run: about 0.0039. Deploy 0.0002, two demo tables and two visitors 0.0037 including the gas sent to their demo wallets.

After the run we opened 30 more demo tables the same day. We read all of them back from the chain: each has the 1,200 test USDC prize, three sealed ballots and one free seat, and stays open for 45 days.

## Hosted site

24 December 2026, [backpat.vercel.app](https://backpat.vercel.app), on the current contract. Headless Chrome on our own computer. Test BNB came from the site's own gas helper, `web/api/drip.js`. One visit at each width.

| Step | 1280 wide | 390 wide, no peek |
| --- | --- | --- |
| Open the app | 2.0 s | 1.8 s |
| Seal the ballot | 12.4 s | 8.3 s |
| Peek at a ballot, refused | 2.0 s | not run |
| Pay everyone | 8.3 s | 28.9 s |
| Peek at a share, refused | 0.8 s | not run |
| Open the share, straight after the payout | 11.3 s | 9.0 s |
| **From opening the page to seeing the share** | **44.3 s** | **55.5 s** |
| Reload and open again, same share | 6.6 s | 6.7 s |
| Share shown | 387 of 1,200 test USDC | 129 of 1,200 test USDC |
| Last transaction | [transaction](https://testnet.bscscan.com/tx/0x29f3a6040875f21cab1c9e3f46e26e441159809d53aecb9a760087f5fd154379) | [transaction](https://testnet.bscscan.com/tx/0x5ea528f857cd19acadd61052cd5d246395ade4b04beefc510235b81ec42924a8) |

One payment took 29 seconds. After 12 seconds the page said it was still working. No side scroll at either width and no errors in the browser. After both visits, 28 demo tables were still open.

The gas helper refused a wrong address and a wrong kind of request. The two visits used about 0.0017 test BNB from its wallet. We searched the files the site serves for the key of that wallet and did not find it.

## First version of the contract

23 December 2026, headless Chrome on our own computer, the app served locally, BSC testnet and Zama's testnet relayer.

Contract, first version: [`0xD6f8A111B2b0988DfAbe7c8169F72fA2097606AE`](https://testnet.bscscan.com/address/0xD6f8A111B2b0988DfAbe7c8169F72fA2097606AE), deployed in [transaction](https://testnet.bscscan.com/tx/0xf3559e944b03191a0b08333c3f00f84b208cfa7824777b24fb00dba44a5a3fc7).

| Step | 1280 wide | 375 wide, clock 10 minutes fast, no peek |
| --- | --- | --- |
| Open the app | 1.9 s | 2.1 s |
| Seal the ballot | 16.3 s | 15.7 s |
| Peek at a ballot, refused | 1.5 s | not run |
| Pay everyone | 5.7 s | 4.7 s |
| Peek at a share, refused | 0.8 s | not run |
| Open the share, after waiting 30 s | 5.9 s | 6.4 s |
| Reload and open again, same share | 6.2 s | 6.5 s |
| Share shown | 348 of 1,200 test USDC | 432 of 1,200 test USDC |
| Seal | [transaction](https://testnet.bscscan.com/tx/0x3ae4ca66cbf2d131fb5d5e7bfed0b4c85b058b429cf0fdca99d2da6fad3eb5d7) | [transaction](https://testnet.bscscan.com/tx/0xedbd3f1c3bfb172c6ce2354c5bec15e5d27f73af3ce430e7ac80b13c6a6b8aa1) |
| Pay | [transaction](https://testnet.bscscan.com/tx/0x44bcb840a3c92a867a9f6925db66cf9da4edd2daeab440d910539290f8340b55) | [transaction](https://testnet.bscscan.com/tx/0xefdbd0b48e3d01dd1e26d7196586a0b3b285c8f4acab2135aec281c9aa8c6070) |

Sealing was the only wait past 10 seconds, and the page says what it is doing the whole time. No side scroll at either width.

The same script checks passed on these two tables. After this run we made the app load the encryption code and Zama's public keys while the visitor gives points. Sealing is quicker in the newer run above.

Test BNB spent on this run: about 0.0041.
