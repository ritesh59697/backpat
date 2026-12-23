// Seat a real team: list the wallets, fund the prize, share the link.
import { ArrowRight, Check, Copy, Plus, X } from "lucide-react";
import { useState } from "react";
import { type Address, isAddress, isAddressEqual, parseEventLogs, parseUnits, zeroAddress } from "viem";
import { Person } from "../art/Person";
import { exactMoney } from "../format";
import { chain, defaultVotingDays } from "../lib/env";
import { appAbi, underlyingAbi } from "../lib/contracts";
import { type Meta, reason, send } from "../lib/split";
import { demoSession, ensureGas, hasInjected, injectedSession, onRightChain, publicClient, type Session, switchChain } from "../lib/wallet";
import { Busy, Notice } from "./Bits";

const DAY = 86400;

export function Create({ meta }: { meta: Meta }) {
  const [members, setMembers] = useState<string[]>(() => Array(meta.minMembers).fill(""));
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState(String(defaultVotingDays));
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<bigint | null>(null);
  const [copied, setCopied] = useState(false);
  const [wrongChain, setWrongChain] = useState<Session | null>(null);

  const n = members.length;
  const step = BigInt(meta.points * (n - 1) * n);
  let asked = 0n;
  try {
    asked = amount ? parseUnits(amount.replace(/,/g, ""), meta.decimals) : 0n;
  } catch {
    asked = 0n;
  }
  const prize = (asked / meta.rate / step) * step;
  const maxDays = Math.floor(Number(meta.maxVotingSeconds) / DAY);
  const wallets = members.map((m) => m.trim());

  const problem = (i: number): string | null => {
    const w = wallets[i]!;
    if (!w) return touched ? (n > meta.minMembers ? "Add a wallet or remove this seat" : "Add a wallet") : null;
    if (!isAddress(w)) return "This is not a wallet address";
    // The empty address would open the seat to any stranger. The contracts cannot vote or spend.
    if ([zeroAddress, meta.app, meta.token, meta.underlying].some((a) => isAddressEqual(a, w))) return "Nobody can vote from this address";
    if (wallets.findIndex((x) => x.toLowerCase() === w.toLowerCase()) !== i) return "This wallet is already on the bench";
    return null;
  };
  const daysProblem = !(Number(days) > 0) ? "Pick at least part of a day" : Number(days) > maxDays ? `At most ${maxDays} days` : null;
  const amountProblem = amount && prize <= 0n ? "Enter a prize above zero" : touched && !amount ? "Enter the prize" : null;
  const valid = wallets.every((w, i) => w && !problem(i)) && prize > 0n && !daysProblem;

  const create = async () => {
    setTouched(true);
    if (!valid) return;
    setError(null);
    setWrongChain(null);
    try {
      setStatus(hasInjected() ? "Waiting for your wallet" : "Making a demo wallet");
      const session = hasInjected() ? await injectedSession() : demoSession();
      if (!(await onRightChain(session))) return setWrongChain(session);
      setStatus("Getting test USDC");
      await ensureGas(session.address);
      const need = prize * meta.rate;
      const usdc = { address: meta.underlying, abi: underlyingAbi };
      const balance = (await publicClient.readContract({ ...usdc, functionName: "balanceOf", args: [session.address] })) as bigint;
      if (balance < need) await send(session, { ...usdc, functionName: "mint", args: [session.address, need - balance] });
      setStatus("Putting the prize on the table");
      await send(session, { ...usdc, functionName: "approve", args: [meta.app, need] });
      const { timestamp } = await publicClient.getBlock();
      const deadline = timestamp + BigInt(Math.floor(Number(days) * DAY));
      const hash = await send(session, { address: meta.app, abi: appAbi, functionName: "createSplit", args: [wallets as Address[], need, deadline] });
      const receipt = await publicClient.getTransactionReceipt({ hash });
      const [event] = parseEventLogs({ abi: appAbi, eventName: "SplitCreated", logs: receipt.logs });
      setCreated((event as unknown as { args: { id: bigint } }).args.id);
    } catch (e) {
      setError(reason(e));
    } finally {
      setStatus(null);
    }
  };

  const link = created === null ? "" : `${window.location.origin}${window.location.pathname}#/split/${created}`;

  return (
    <section className="table new" aria-label="New table" aria-busy={status !== null}>
      <h2 className="sr">The bench</h2>
      <ul className="bench" style={{ "--n": meta.maxMembers } as React.CSSProperties}>
        {Array.from({ length: meta.maxMembers }, (_, i) => {
          const seated = i < n;
          const issue = seated ? problem(i) : null;
          const ok = seated && isAddress(wallets[i]!) && !issue;
          if (!seated && (i > n || created !== null))
            return (
              <li key={i} className="seat blank" aria-hidden>
                <div className="figure" />
                <div className="card" />
              </li>
            );
          return (
            <li key={i} className="seat">
              <div className={ok ? "figure" : "figure empty"}>
                <Person look={i} />
              </div>
              <div className="card">
                {seated ? (
                  <>
                    <div className="who">
                      <label htmlFor={`wallet${i}`}>
                        <h3>Teammate {i + 1}</h3>
                      </label>
                      {n > meta.minMembers && created === null && (
                        <button className="step" aria-label={`Remove teammate ${i + 1}`} onClick={() => setMembers(members.filter((_, j) => j !== i))}>
                          <X size={18} aria-hidden />
                        </button>
                      )}
                    </div>
                    <input
                      id={`wallet${i}`}
                      className="field mono"
                      placeholder="0x wallet"
                      value={members[i]}
                      spellCheck={false}
                      autoComplete="off"
                      disabled={created !== null || status !== null}
                      aria-invalid={issue !== null}
                      aria-describedby={`issue${i}`}
                      onChange={(e) => setMembers(members.map((m, j) => (j === i ? e.target.value : m)))}
                    />
                    <p id={`issue${i}`} className={issue ? "field-note bad" : "field-note"}>
                      {issue ?? (ok ? "Seated" : "Their wallet address")}
                    </p>
                  </>
                ) : (
                  <button className="add" disabled={status !== null} onClick={() => setMembers([...members, ""])}>
                    <Plus size={20} aria-hidden /> Add a teammate
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="floor" role="status">
        {status ? (
          <Busy>{status}</Busy>
        ) : wrongChain ? (
          <Notice
            title="Your wallet is on another network"
            actions={
              <button
                className="btn"
                onClick={() =>
                  switchChain(wrongChain).then(
                    () => setWrongChain(null),
                    (e) => (setWrongChain(null), setError(reason(e))),
                  )
                }
              >
                Switch to {chain.name}
              </button>
            }
          >
            Tables live on {chain.name}. Nothing was sent.
          </Notice>
        ) : created !== null ? (
          <Notice
            title="The table is set"
            actions={
              <>
                <button
                  className="btn"
                  onClick={() =>
                    navigator.clipboard.writeText(link).then(
                      () => setCopied(true),
                      () => setError("Copying is blocked here. Select the link instead."),
                    )
                  }
                >
                  {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />} {copied ? "Copied" : "Copy the link"}
                </button>
                <a className="btn quiet" href={`#/split/${created}`}>
                  Open the table
                </a>
              </>
            }
            error={error}
          >
            {exactMoney(meta, prize)} test USDC is locked in. Send your team this link: <span className="link-text">{link}</span>
          </Notice>
        ) : (
          <div className="row form">
            <label className="big-field">
              <span>Prize</span>
              <span className="money">
                <input inputMode="decimal" placeholder="1,200" value={amount} aria-invalid={amountProblem !== null} onChange={(e) => setAmount(e.target.value)} />
                test USDC
              </span>
              <span className={amountProblem ? "field-note bad" : "field-note"}>
                {amountProblem ?? (prize > 0n && prize * meta.rate !== asked ? `Exactly ${exactMoney(meta, prize)}, so nothing is left over` : "We mint the test money for you")}
              </span>
            </label>
            <label className="big-field">
              <span>Voting stays open</span>
              <span className="money">
                <input inputMode="decimal" className="narrow" value={days} aria-invalid={daysProblem !== null} onChange={(e) => setDays(e.target.value)} />
                days
              </span>
              <span className={daysProblem ? "field-note bad" : "field-note"}>{daysProblem ?? "It pays out sooner once everyone has voted"}</span>
            </label>
            <div className="actions">
              <button className="btn" onClick={create}>
                Set the table <ArrowRight size={18} aria-hidden />
              </button>
              <p className="note">{hasInjected() ? "You confirm three steps in your wallet" : "Uses this browser’s demo wallet"}</p>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
      {n === meta.minMembers && created === null && (
        <footer className="small-print">
          <span>
            In a team of {meta.minMembers} everyone has to vote. With fewer than {meta.minBallots} ballots the prize splits equally, because a payout would
            give a ballot away.
          </span>
        </footer>
      )}
    </section>
  );
}
