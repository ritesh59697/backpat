// The bench. Teammates sit with their backs to you, and everything you can do is under them.
import { ArrowRight, Check, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { zeroAddress } from "viem";
import { Hand } from "../art/Hand";
import { Packet } from "../art/Packet";
import { MOST_PRINTS, Person } from "../art/Person";
import { money, short, timeLeft } from "../format";
import { chain, explorerUrl, isLocal, pointsPerPat } from "../lib/env";
import { findPaidDemoTable, type Meta, NO_TABLE } from "../lib/split";
import type { TableState } from "../lib/useTable";
import { hasInjected } from "../lib/wallet";
import { Busy, Notice } from "./Bits";
import { ChainCodes, ChainFloor } from "./ChainView";

export function Table({ meta, t }: { meta: Meta; t: TableState }) {
  // The button you pressed is often gone after the step. Keep keyboard focus at the table.
  const floor = useRef<HTMLDivElement>(null);
  const [chainView, setChainView] = useState(false);
  const worked = useRef(false);
  useEffect(() => {
    if (t.busy) worked.current = true;
    else if (worked.current) {
      worked.current = false;
      if (document.activeElement === document.body) floor.current?.focus({ preventScroll: true });
      floor.current?.scrollIntoView({ block: "nearest" });
    }
  }, [t.busy]);

  if (t.split === undefined)
    return (
      <Bench n={4}>
        {t.lost ? (
          <Notice
            title={t.error === NO_TABLE ? "There is no such table" : "The test chain is not answering"}
            actions={
              <button className="btn" onClick={t.retryLoad} disabled={t.busy !== null}>
                Try again
              </button>
            }
          >
            {t.error === NO_TABLE ? "Check the link with the person who set it up." : "We could not load the table. This is usually over in a minute. Nothing you did is lost."}
          </Notice>
        ) : (
          <Busy>Finding you a seat</Busy>
        )}
      </Bench>
    );

  if (t.split === null) return <AllTaken />;

  const { split } = t;
  const giving = t.phase === "give";
  const asking = giving && !chainView && t.busy === null;
  const received = t.payout && split.prize > 0n ? Number(t.payout.arrived * BigInt(meta.points * t.n)) / Number(split.prize) : 0;
  // With too few ballots the share is an equal split, not pats from anyone.
  const myPrints = received > 0 && split.votes >= meta.minBallots ? Math.max(1, Math.round((received / (meta.points * (t.n - 1))) * MOST_PRINTS)) : 0;

  return (
    <section className={chainView ? "table on-chain" : "table"} aria-label="The table" aria-busy={t.busy !== null}>
      <h2 className="sr">The table</h2>
      <div className="over">
        <p className="lead">{asking ? tapHint(t) : `${money(meta, split.prize)} test USDC ${split.paid ? "paid out" : "to split"}`}</p>
        <button className="switch" role="switch" aria-checked={chainView} onClick={() => setChainView(!chainView)}>
          <span className="track" aria-hidden />
          What the chain sees
        </button>
      </div>
      <ul className="bench" style={{ "--n": t.n } as React.CSSProperties}>
        {split.members.map((member, i) => {
          const k = t.others.indexOf(i);
          const mine = i === t.seat;
          const name = t.name(i);
          const value = k >= 0 ? t.points[k]! : 0;
          return (
            <li key={i} className={mine ? "seat mine" : "seat"}>
              <Bubble t={t} i={i} mine={mine} />
              {giving && !mine && !chainView ? (
                <button
                  className="figure"
                  aria-label={`Pat ${name} on the back, ${pointsPerPat} points`}
                  disabled={t.left === 0 || t.busy !== null}
                  onClick={() => t.give(k, value + Math.min(pointsPerPat, t.left))}
                >
                  <Person look={i} prints={Math.ceil(value / pointsPerPat)} />
                </button>
              ) : (
                <div className={member === zeroAddress && !mine ? "figure empty" : "figure"}>
                  <Person look={i} prints={mine && !chainView ? myPrints : 0} />
                </div>
              )}
              <div className="card">
                <div className="who">
                  <h3>{name}</h3>
                  {!t.isDemo && <code>{mine && t.session ? short(t.session.address) : member === zeroAddress ? "first to vote sits here" : short(member)}</code>}
                  {giving && !mine && !chainView && (
                    <>
                      <span className="from" aria-hidden>
                        From you
                      </span>
                      <output aria-label={`Points for ${name}`}>{value}</output>
                    </>
                  )}
                </div>
                {chainView ? (
                  <ChainCodes t={t} i={i} />
                ) : giving ? (
                  mine ? (
                    <p className="note">You can’t pat your own back. That is up to them.</p>
                  ) : (
                    <div className="give">
                      <button className="step" aria-label={`One point less for ${name}`} disabled={value === 0 || t.busy !== null} onClick={() => t.give(k, value - 1)}>
                        <Minus size={18} aria-hidden />
                      </button>
                      <input
                        type="range"
                        aria-label={`Points for ${name}`}
                        min={0}
                        max={meta.points}
                        value={value}
                        disabled={t.busy !== null}
                        style={{ "--v": `${(value / meta.points) * 100}%` } as React.CSSProperties}
                        onChange={(e) => t.give(k, Number(e.target.value))}
                      />
                      <button className="step" aria-label={`One point more for ${name}`} disabled={t.left === 0 || t.busy !== null} onClick={() => t.give(k, value + 1)}>
                        <Plus size={18} aria-hidden />
                      </button>
                    </div>
                  )
                ) : (
                  <SeatStatus t={t} i={i} mine={mine} />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className={(t.refused || chainView) && !t.busy ? "floor dark" : giving ? "floor giving" : "floor"} role="status" aria-atomic={!giving || t.busy !== null} tabIndex={-1} ref={floor}>
        {chainView && !t.busy ? <ChainFloor t={t} /> : <Floor meta={meta} t={t} received={received} />}
      </div>

      <footer className="small-print">
        {t.isDemo && (
          <span>
            <strong>Demo table</strong> with simulated teammates, who voted at random
          </span>
        )}
        <span>
          Prize <strong>{money(meta, split.prize)} test USDC</strong>
        </span>
        <span>
          {split.votes} of {t.n} ballots sealed
        </span>
        <span>{split.paid ? "Paid" : t.closed ? "Voting closed" : `Voting closes ${timeLeft(t.now, split.deadline)}`}</span>
        {t.lastTx &&
          (explorerUrl ? (
            <a href={`${explorerUrl}/tx/${t.lastTx}`} target="_blank" rel="noreferrer">
              Last transaction
            </a>
          ) : (
            <span>
              Last transaction <code>{short(t.lastTx)}</code>
            </span>
          ))}
      </footer>
    </section>
  );
}

const tapHint = (t: TableState) => (t.left > 0 ? `Tap a back to give ${Math.min(pointsPerPat, t.left)} points` : "Happy with it? Seal your ballot");

function AllTaken() {
  const [finished, setFinished] = useState<bigint | null>(null);
  useEffect(() => {
    findPaidDemoTable().then(setFinished, () => setFinished(null));
  }, []);
  return (
    <Bench n={4}>
      <Notice
        title="Every demo seat is taken"
        actions={
          <>
            {finished !== null && (
              <a className="btn" href={`#/split/${finished}`}>
                Look at a finished table
              </a>
            )}
            <a className={finished !== null ? "btn quiet" : "btn"} href="#/new">
              Set up your own
            </a>
          </>
        }
      >
        Each demo table has one open seat, and other visitors got here first.
        {finished !== null && " You can still try to open somebody’s pay packet on a finished one."}
      </Notice>
    </Bench>
  );
}

/** The bench with nobody on it yet, or with something to say. */
export function Bench({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <section className="table" aria-label="The table">
      <h2 className="sr">The table</h2>
      <ul className="bench ghosts" style={{ "--n": n } as React.CSSProperties} aria-hidden>
        {Array.from({ length: n }, (_, i) => (
          <li key={i} className="seat">
            <div className="figure empty">
              <Person look={i} />
            </div>
          </li>
        ))}
      </ul>
      <div className="floor alone" role="status">
        {children}
      </div>
    </section>
  );
}

/** What this seat is doing, straight from the contract. The card below never repeats it. */
function Bubble({ t, i, mine }: { t: TableState; i: number; mine: boolean }) {
  const split = t.split!;
  const thinking = !split.paid && !split.voted[i] && !t.closed;
  const free = split.members[i] === zeroAddress && !mine;
  const words = split.paid
    ? split.isUnpaid?.[i]
      ? "Not paid yet"
      : "Paid"
    : split.voted[i]
      ? "Ballot sealed"
      : t.closed
        ? "No ballot"
        : free
          ? "Free seat"
          : "Still thinking";
  return (
    <p className={thinking ? "bubble thinking" : "bubble"}>
      <span className="sr">{t.name(i)}: </span>
      {words}
    </p>
  );
}

function SeatStatus({ t, i, mine }: { t: TableState; i: number; mine: boolean }) {
  const split = t.split!;
  const voted = split.voted[i];
  const opened = mine && t.payout !== null;
  if (split.paid)
    return (
      <div className="status">
        <Packet open={opened} size={52} />
        <span>
          {split.isUnpaid?.[i] ? "The share is held in the contract" : opened ? "Opened by you" : mine ? "Only you can open it" : "Only they can open it"}
        </span>
        {!mine && voted && <Peek t={t} i={i} />}
      </div>
    );
  return (
    <div className="status">
      {voted ? <Packet size={52} /> : <span className="no-packet" aria-hidden />}
      <span>{voted ? (mine ? "Nobody can open it, not even you" : "Nobody can open it") : t.closed ? "Counts as an equal split" : "Nothing to open yet"}</span>
      {!mine && voted && <Peek t={t} i={i} />}
    </div>
  );
}

function Peek({ t, i }: { t: TableState; i: number }) {
  if (!t.session || !t.rightChain) return null;
  return (
    <button className="link" disabled={t.busy !== null} onClick={() => t.peek(i)}>
      Try to peek
    </button>
  );
}

/** The row under the seats: one thing to know and one thing to do. */
function Floor({ meta, t, received }: { meta: Meta; t: TableState; received: number }) {
  const split = t.split!;
  const tooFew = split.votes < meta.minBallots;

  if (t.session && !t.rightChain)
    return (
      <Notice
        title="Your wallet is on another network"
        error={t.error}
        actions={
          <button className="btn" disabled={t.busy !== null} onClick={t.fixChain}>
            {t.busy ?? `Switch to ${chain.name}`}
          </button>
        }
      >
        This table lives on {chain.name}. Your wallet will ask you to confirm the switch.
      </Notice>
    );

  if (t.busy) return <Busy usual={t.usual}>{t.busy}</Busy>;

  if (t.refused)
    return (
      <div className="row refusal">
        <strong className="no">No.</strong>
        <div className="notice-text">
          <h3>
            {t.name(t.refused.seat)}’s {split.paid ? "pay packet" : "ballot"} stays shut
          </h3>
          <p>
            Your wallet asked just now and was refused.{" "}
            {split.paid
              ? "A pay packet opens only for the wallet it was sent to."
              : "No wallet has permission to open a ballot, not even the one that sealed it."}{" "}
            This is all you get:
          </p>
          <code className="value">{t.refused.handle}</code>
        </div>
        <div className="actions">
          <button className="btn quiet" onClick={t.clearRefused}>
            Fair enough
          </button>
        </div>
      </div>
    );

  switch (t.phase) {
    case "connect":
      return (
        <Notice
          title="Is one of these seats yours?"
          error={t.error}
          actions={
            <>
              {hasInjected() && (
                <button className="btn" onClick={t.useOwnWallet}>
                  Connect my wallet
                </button>
              )}
              <button className={hasInjected() ? "btn quiet" : "btn"} onClick={t.useDemoWallet}>
                Use this browser’s demo wallet
              </button>
            </>
          }
        >
          {hasInjected()
            ? "Connect the wallet your team listed for you."
            : "This browser has no wallet in it. Open the link where the wallet your team listed lives."}
        </Notice>
      );

    case "outsider":
      return (
        <Notice
          title="You are not at this table"
          error={t.error}
          actions={
            <>
              {hasInjected() && (
                <button className="btn" onClick={t.useOwnWallet}>
                  Use another account
                </button>
              )}
              <a className="btn quiet" href="#/">
                Play the demo table
              </a>
            </>
          }
        >
          The wallet <code>{short(t.session!.address)}</code> has no seat here. Only the wallets on the bench can vote. You can still watch the ballots
          come in.
        </Notice>
      );

    case "give":
      return (
        <div className="row">
          <div className="hands">
            {t.left > 0 ? <p className="hands-title on-phone">{tapHint(t)}</p> : <p className="hands-title">All {meta.points} given. Ready to seal</p>}
            <div className="hands-row">
              {Array.from({ length: Math.ceil(meta.points / pointsPerPat) }, (_, i) => (
                <Hand key={i} size={32} className={i * pointsPerPat < t.left ? "hand" : "hand used"} />
              ))}
              {t.left < meta.points && (
                <button className="link" onClick={t.startOver}>
                  <RotateCcw size={14} aria-hidden /> Start over
                </button>
              )}
            </div>
            {t.error && (
              <p className="error" role="alert">
                {t.error}
              </p>
            )}
          </div>
          <div className="actions">
            {t.left > 0 && (
              <p className="left" id="points-left" aria-atomic="true">
                <strong>{t.left}</strong> {t.left === 1 ? "point" : "points"} left
              </p>
            )}
            {/* Always there, so the next step is in sight. It stays in the tab order and says why it waits. */}
            <button className="btn" aria-disabled={t.left > 0} aria-describedby={t.left > 0 ? "points-left" : undefined} onClick={() => t.left === 0 && t.seal()}>
              Seal my ballot <ArrowRight size={18} aria-hidden />
            </button>
            {t.isDemo && !t.session && (
              <p className="note">
                No install. We make a demo wallet for you.
                {hasInjected() && (
                  <button className="link" onClick={t.useOwnWallet}>
                    Use my own
                  </button>
                )}
              </p>
            )}
            {t.session && (
              <p className="note">
                {t.session.kind === "demo" ? "Demo wallet" : "Your wallet"} <code>{short(t.session.address)}</code>
              </p>
            )}
          </div>
        </div>
      );

    case "wait":
      return (
        <Notice
          title={`Sealed. Waiting for ${t.n - split.votes} more`}
          error={t.error}
          art={<Packet size={96} />}
        >
          Your hand prints are gone from the page, and nobody can bring them back. We look for new ballots every few seconds. Voting closes{" "}
          {timeLeft(t.now, split.deadline)}.{" "}
          {tooFew
            ? `If fewer than ${meta.minBallots} ballots are in by then, the prize splits equally.`
            : "After that a missing ballot counts as an equal split."}
        </Notice>
      );

    case "ready":
      return (
        <Notice
          title={t.everyoneIn ? "Every ballot is sealed" : tooFew ? "Too few ballots, so it splits equally" : "Time is up"}
          error={t.error}
          art={<Packet size={96} />}
          actions={
            <button className="btn" onClick={t.pay}>
              Pay everyone <ArrowRight size={18} aria-hidden />
            </button>
          }
        >
          {t.everyoneIn
            ? "The contract adds the points while they stay encrypted, then pays each person. Anyone can press this button."
            : tooFew
              ? `With fewer than ${meta.minBallots} ballots, a payout would show what somebody wrote. So no ballot is counted.`
              : "Missing ballots count as an equal split. Anyone can press this button."}
        </Notice>
      );

    case "paid":
      if (t.mySeat < 0)
        return (
          <Notice
            title="This table has been paid"
            error={t.error}
            actions={
              t.isDemo ? (
                <button className="btn" onClick={t.another}>
                  Find me an open table
                </button>
              ) : t.session ? undefined : (
                <>
                  {hasInjected() && (
                    <button className="btn" onClick={t.useOwnWallet}>
                      Connect my wallet
                    </button>
                  )}
                  <button className={hasInjected() ? "btn quiet" : "btn"} onClick={t.useDemoWallet}>
                    Use this browser’s demo wallet
                  </button>
                </>
              )
            }
          >
            Every pay packet went out. Each one opens only for the wallet it was sent to.
          </Notice>
        );
      if (!t.payout)
        return (
          <Notice
            title="Payday"
            error={t.error}
            art={<Packet size={96} />}
            actions={
              <button className="btn" onClick={t.open}>
                Open my packet <ArrowRight size={18} aria-hidden />
              </button>
            }
          >
            {split.isUnpaid?.[t.mySeat]
              ? "The token refused to pay your seat. Your share is safe in the contract. Open your packet to send it again."
              : "Your share is in your wallet as confidential test USDC. You sign once to read it, and nobody else can."}
          </Notice>
        );
      return <Opened meta={meta} t={t} received={received} />;
  }
}

function Opened({ meta, t, received }: { meta: Meta; t: TableState; received: number }) {
  const split = t.split!;
  const { arrived, owed, addedUp } = t.payout!;
  const percent = Number((arrived * 1000n) / split.prize) / 10;
  const whole = Math.round(received);
  if (owed > 0n)
    return (
      <Notice
        title={`${money(meta, owed)} test USDC did not arrive`}
        error={t.error}
        actions={
          <button className="btn" onClick={t.retry}>
            Send it again
          </button>
        }
      >
        The token did not move your share. It is still held for you in the contract, and only you can see that.
        {arrived > 0n && ` ${money(meta, arrived)} did arrive.`}
      </Notice>
    );
  return (
    <div className="row opened">
      <div className="amount">
        <strong>{money(meta, arrived)}</strong>
        <span>test USDC, {percent}% of the prize</span>
      </div>
      <div className="opened-text">
        <p>
          {split.votes < meta.minBallots
            ? "Too few ballots were sealed, so the prize was split equally."
            : received === 0
              ? "Nobody gave you points this time."
              : `Your team gave you ${Math.abs(received - whole) < 0.001 ? whole : `about ${whole}`} points between them. You feel the pats. You never see whose hand it was.`}
        </p>
        {addedUp !== null && (
          <p className="note">
            <Check size={16} aria-hidden />{" "}
            {split.votes < meta.minBallots
              ? `Your own ballot ${addedUp ? "added up, but" : "did not add up, and"} no ballot was counted`
              : addedUp
                ? "Your own ballot added up and was counted"
                : "Your own ballot did not add up, so it counted as an equal split"}
          </p>
        )}
      </div>
      <div className="actions">
        {t.isDemo && (
          <button className="btn quiet" onClick={t.another}>
            Play again
          </button>
        )}
        <a className="btn" href="#/new">
          Set up a table for my team
        </a>
        {isLocal && <span className="sr">Local test chain</span>}
      </div>
    </div>
  );
}
