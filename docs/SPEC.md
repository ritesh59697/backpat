# Backpat spec

A team of 3 to 5 people wins a prize. Nobody names their own share. Each member privately divides 100 points among the other members, and the prize pays itself out by the totals. Nobody sees who gave what.

## Why it needs encryption

With public points, people copy each other, return favours and avoid giving a low number to someone's face. The split only works if a ballot cannot be read, by teammates, by the person who paid, or by the people who run the app.

## Flow

1. **Create.** The funder lists the seats and a deadline, and pays the prize in the plain token. The contract wraps it into the confidential token at once, so the prize is real and public before anyone votes.
2. **Vote.** Each member sends encrypted points for every other seat. One ballot per seat. It cannot be changed.
3. **Settle.** Anyone can call it once all seats have voted, or after the deadline. The contract adds the encrypted points per seat and sends each share as a confidential transfer.
4. **Read.** Each member decrypts only their own share, and what is still owed to them if a payment did not arrive.

## Three ballots or none

Who has voted is public, and a missing ballot is a known number. So a payout hides a ballot only when at least two other ballots are mixed into it. If just two people vote, each could read the other's points straight out of their own payout.

So ballots count only when at least three are sealed. With fewer, no ballot is used and the prize splits equally. This is fixed in the contract, because it follows from the math.

The cost: in a team of 3, one person who stays silent forces an equal split. In a team of 4 it takes two, in a team of 5 it takes three. The ballots that were sealed are then not used.

## The math

Let `P` be the points per ballot (100), `n` the number of seats and `D = P × (n−1) × n`.

* A valid ballot (points add to `P`) counts each entry `p` as `p × (n−1)`.
* A missing ballot counts `P` for every other seat. With fewer than three ballots, all of them count this way. Who voted is public, so this gives nothing away.
* An invalid ballot is replaced by the most even one that whole points allow, counted like a valid one. The points that do not divide go to the seats after the voter's, one each.
* Either way one ballot is worth `P × (n−1)` units, so all ballots together are always exactly `D` units.
* The prize is rounded down to a multiple of `D` before it is pulled from the funder. The remainder never leaves the funder.
* `share = units for the seat × (prize ÷ D)`.

So the shares add up to the prize exactly, with no leftover, and the contract never needs an encrypted division.

## Who can read what

| Data | Stored as | Who can decrypt |
|---|---|---|
| Points from one member to another | encrypted | nobody, not even the voter |
| Whether your ballot added to 100 | encrypted | only you |
| Total units per seat | encrypted | nobody can open it. A member can work out their own total from their payout |
| Your payout | encrypted | only you |
| What is still owed to you | encrypted | only you |
| Prize size, seats, who has voted, deadline | public | everyone |

"Nobody" means that no wallet has permission. The decryption key is held together by the operators of the Zama Protocol, who follow the permissions the contract sets. Backpat relies on them, like every app on that protocol.

One exception to know: the confidential token belongs to its issuer, and its owner can appoint observers who may read transfer amounts and balances. The app reads the list from the token and shows it. It cannot affect ballots, which live in our contract.

## Cases

| Case | What happens |
|---|---|
| Points do not add to 100 | The ballot silently counts as the most even split that whole points allow (34, 33 and 33 in a team of 4). Nobody else can tell. The app blocks it before sending, so only a ballot made by hand can do this. |
| A member never votes | After the deadline their ballot counts as an equal split, if at least three others voted. |
| Fewer than three ballots | The prize splits equally and no ballot is used. |
| Nobody votes | The prize splits equally. |
| A deadline typed far too late | Refused. The longest voting time is set at deployment (90 days in `contracts/config/split.json`). Otherwise one silent member could lock the prize for good. |
| Second ballot from the same seat | Refused. |
| Vote after the deadline | Refused. |
| Settle twice | Refused. |
| Token refuses one recipient | Other payments go through. That share stays in the contract and anyone can send it again. It cannot go to another wallet, so if the token refuses that wallet for good, the share stays there for good. |
| Token moves nothing but does not fail | ERC 7984 works this way when it cannot move an amount. The contract subtracts what really moved, still encrypted, and keeps the rest as owed. Only the recipient can see it and send it again. |
| Someone copies another member's sealed ballot | Refused. The proof is bound to the wallet that made it. |
| A ballot without a proof | Refused. Otherwise a voter could submit a number that a buyer can read too. |
| An open seat nobody takes | Its share goes back to the funder. |
| Rounding | No leftover, see the math. |

## What stays private, and what can leak

* The payouts are a result of the ballots, so they say something about them. A payout of zero means every teammate gave you zero. The highest possible payout means everyone gave you everything.
* If all members but one share their ballots and payouts with each other, they can work out the last ballot. **In a team of 3 that takes two people.** What hides you is the number of sealed ballots, not the number of seats. In a team of 5 where only three people vote, two of those voters can compare notes and read exactly what the third gave each of them.
* A very high or very low payout says more than one in the middle. In a team of 3, a payout near zero means both teammates gave you almost nothing.
* Turning your payout into plain USDC makes the amount public. In a team of 3, one public payout is enough for a teammate to work out both other ballots. Keep it in the confidential token if that matters.
* The share of an open seat that nobody takes goes back to the funder, who can read it. A funder who is also a member then knows two totals.
* One person with two wallets has two seats. The team has to know whose wallets are on the list. An open seat goes to the first wallet that votes from it, and a stranger with several wallets can take several and keep most of the prize. The app makes open seats only for the demo tables, never for a real team.
* A member can always choose to tell or prove what they voted. The app does not stop friends agreeing a deal outside it.
* Using the same sealed ballot on two tables shows that the two are the same. It does not show the points. The app encrypts again each time.
* Addresses, timing and the prize size are public.

## Self review

We reviewed our own contract on Dec 22 2026. This is not an audit and nobody else has checked it. Each finding first got a test that failed, then a fix. The tests are in `contracts/test/Review.t.sol`.

| Severity | Finding | Fix |
|---|---|---|
| High, privacy | With one or two ballots, a payout showed exactly what a voter gave. In a team of 3 with one silent member, both voters could read each other's whole ballot. | Ballots count only when three are sealed. |
| Medium | A transfer that moved nothing without failing still marked the seat as paid, and the share could never be sent again. | The contract tracks what is still owed, encrypted, and the recipient can send it again. |
| Medium | There was no upper limit on the deadline. A date typed in milliseconds plus one silent member locked the prize for good. | A longest voting time, set at deployment. |
| Low | A ballot could be sent without a proof, using a number other people can also read. That made a ready receipt for buying votes. | A proof is required. |

Checked and not a problem: copying or replaying another member's ballot, paying twice or stealing through a token that calls back, extra tokens sent to the contract, the prize changing after the first ballot, one table spending the prize of another, and leftovers from rounding (there are none). A caller can use up the computation limit so that a payment is refused. The money stays owed and can be sent again.

## Second self review

We read the deployed contract again on Dec 23 2026, looking for ways in. This is still not an audit. Money: nothing found that loses, steals or locks a prize. Privacy: one leak and one claim that was too strong. The leak is fixed in the contract that is deployed now. The tests are in `contracts/test/KnownLimits.t.sol`.

| Severity | Finding | What we did |
|---|---|---|
| Low, privacy | In a team of 4, a share showed how many of the other ballots did not add to 100. Points count three times over there, and 100 does not divide by three, so the remainder gave it away. With two such ballots, the recipient could read the third number exactly, but not whose it was. Teams of 3 and 5 were not affected. The app never sends such a ballot. | Fixed and deployed again on 23 December 2026. Such a ballot is now replaced by whole points, like any real one. |
| Low, privacy | We said larger teams are safer. That is only true for the people who vote. | Corrected above and in the app. |
| Low, by design | Open seats can be swept by one stranger with several wallets. | Written down above. The create form now also refuses the empty address, which would have made an open seat by mistake. |

Checked and not a problem: opening a table without money by filling the token to its limit first (the token refuses, also tested against the real test token on a fork), and a caller who gives too little gas (either nothing happens or every share is paid or still owed).

About the demo tables: we hold the wallets of the three demo teammates. We do not store or print their ballots, but nobody except us can check that. Your ballot on a real table does not depend on us.

## Limits

Testnet only. Test USDC, not real money. Self reviewed, not audited.

## Road to mainnet

Point the contract at a confidential USDT wrapper on BNB Chain once Zama's mainnet is live there, get an audit, and keep the same code. The contract has no owner and no upgrade path.
