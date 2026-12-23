// Everything a table can do, without any drawing. The view is in components/Table.tsx.
import { useCallback, useEffect, useState } from "react";
import { type Hex, zeroAddress } from "viem";
import { seatName } from "../format";
import { appAbi } from "./contracts";
import { chainId, pollMs, usualSeconds } from "./env";
import { ballotHandle, errorCode, findDemoTable, loadSplit, type Meta, owedHandle, reason, send, shareHandle, type Split, validityHandle, wasRefused } from "./split";
import { demoSession, ensureGas, hasDemoKey, injectedSession, onRightChain, publicClient, type Session, switchChain, watchWallet } from "./wallet";
import { decrypt, encryptPoints, warmUp } from "./zama";

export type Payout = { arrived: bigint; owed: bigint; addedUp: boolean | null };
export type Sealed = { from: number; to: number; handle: Hex };
export type Phase = "connect" | "outsider" | "give" | "wait" | "ready" | "paid";

export function useTable(meta: Meta, splitId: bigint | null) {
  const isDemo = splitId === null;
  const tableKey = `backpat.table.${chainId}.${meta.app}`;
  const [session, setSession] = useState<Session | null>(() => (isDemo && hasDemoKey() ? demoSession() : null));
  const [rightChain, setRightChain] = useState(true);
  const [split, setSplit] = useState<Split | null | undefined>(undefined);
  const [now, setNow] = useState(0n);
  const [busy, setBusy] = useState<string | null>(null);
  const [usual, setUsual] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [given, setGiven] = useState<number[]>([]);
  const [payout, setPayout] = useState<Payout | null>(null);
  const [refused, setRefused] = useState<{ seat: number; handle: Hex } | null>(null);
  const [sealed, setSealed] = useState<Sealed[]>([]);
  const [shares, setShares] = useState<Hex[]>([]);
  const [lastTx, setLastTx] = useState<Hex | null>(null);

  const remember = (id: bigint | null) => {
    try {
      if (id === null) localStorage.removeItem(tableKey);
      else localStorage.setItem(tableKey, String(id));
    } catch {
      /* without storage the table is simply picked again after a reload */
    }
  };

  const show = useCallback(async (next: Split | null) => {
    setNow((await publicClient.getBlock()).timestamp);
    const pairs = next ? next.members.flatMap((_, from) => next.members.map((_, to) => ({ from, to }))).filter((p) => p.from !== p.to && next.voted[p.from]) : [];
    setSealed(await Promise.all(pairs.map(async (p) => ({ ...p, handle: await ballotHandle(next!.id, p.from, p.to) }))));
    setShares(next?.paid ? await Promise.all(next.members.map((_, i) => shareHandle(next.id, i))) : []);
    setSplit(next);
    setLost(false);
  }, []);

  const refresh = useCallback(async () => {
    if (splitId !== null) return show(await loadSplit(splitId));
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(tableKey);
    } catch {
      /* no storage */
    }
    let next = saved === null ? null : await loadSplit(BigInt(saved)).catch(() => null);
    // A saved table that ended or filled up without us is left behind.
    const mine = next && session && next.members.includes(session.address);
    if (!next || (!mine && (next.paid || !next.members.includes(zeroAddress)))) next = await findDemoTable();
    return show(next);
  }, [splitId, session, tableKey, show]);

  useEffect(() => {
    refresh().catch((e) => {
      setError(reason(e));
      setLost(true);
    });
  }, [refresh]);

  useEffect(() => {
    if (!session) return;
    const check = () => onRightChain(session).then(setRightChain, () => setRightChain(false));
    check();
    return watchWallet(session, () => {
      setPayout(null);
      injectedSession().then(setSession, () => setSession(null));
    });
  }, [session]);

  const n = split?.members.length ?? 0;
  const me = session?.address.toLowerCase();
  const openSeat = split ? split.members.indexOf(zeroAddress) : -1;
  const mySeat = split && me ? split.members.findIndex((m) => m.toLowerCase() === me) : -1;
  const seat = mySeat >= 0 ? mySeat : session || isDemo ? openSeat : -1;
  const others = split ? split.members.map((_, i) => i).filter((i) => i !== seat) : [];
  const points = others.map((_, k) => given[k] ?? 0);
  const left = meta.points - points.reduce((a, b) => a + b, 0);
  const closed = Boolean(split && now >= split.deadline);
  const everyoneIn = Boolean(split && split.votes === n);
  const hasVoted = Boolean(split && mySeat >= 0 && split.voted[mySeat]);
  const name = (i: number) => (split ? seatName(split, i, seat, isDemo) : "");

  let phase: Phase = "give";
  if (split?.paid) phase = "paid";
  else if (everyoneIn || closed) phase = "ready";
  else if (hasVoted) phase = "wait";
  else if (!session && !isDemo) phase = "connect";
  else if (seat < 0) phase = "outsider";

  // While others still have to act, look again every few seconds.
  const waiting = Boolean(split) && phase !== "give" && phase !== "paid";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => refresh().catch(() => setLost(true)), pollMs);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  const run = async (label: string, work: () => Promise<void>, step?: keyof NonNullable<typeof usualSeconds>) => {
    setBusy(label);
    setUsual(step && usualSeconds ? usualSeconds[step] : null);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(null);
    }
  };

  /** The demo makes its wallet at the first action that needs one. */
  const actor = () => {
    const s = session ?? demoSession();
    if (!session) setSession(s);
    return s;
  };

  const give = (k: number, value: number) => {
    const next = [...points];
    next[k] = Math.max(0, Math.min(Math.round(value), points[k]! + left));
    setGiven(next);
    setError(null);
    if (session || isDemo) warmUp(session ?? demoSession(), meta.app, others.length);
  };

  const seal = () =>
    run("Encrypting your points in this browser", async () => {
      const s = actor();
      const [{ handles, proof }] = await Promise.all([encryptPoints(s, meta.app, points), ensureGas(s.address)]);
      setBusy(s.kind === "demo" ? "Sending your sealed ballot" : "Confirm in your wallet");
      try {
        setLastTx(await send(s, { address: meta.app, abi: appAbi, functionName: "castBallot", args: [split!.id, BigInt(seat), handles, proof] }));
      } catch (e) {
        // Two visitors can reach the same open seat. The second one is moved to a free table.
        if (!isDemo || !["NotYourSeat", "AlreadyVoted", "AlreadyPaid"].includes(errorCode(e))) throw e;
        remember(null);
        await show(await findDemoTable());
        throw new Error("Someone else just took that seat, so here is a fresh table. Your points are still set.");
      }
      if (isDemo) remember(split!.id);
      await show(await loadSplit(split!.id));
    }, "seal");

  const pay = () =>
    run(split!.votes >= meta.minBallots ? "Adding up sealed ballots and paying everyone" : "Paying everyone", async () => {
      const s = actor();
      await ensureGas(s.address);
      setLastTx(await send(s, { address: meta.app, abi: appAbi, functionName: "paySplit", args: [split!.id] }));
      await show(await loadSplit(split!.id));
    }, "pay");

  const readPayout = async (s: Session) => {
    const wanted = [await shareHandle(split!.id, mySeat), await owedHandle(split!.id, mySeat)];
    if (hasVoted) wanted.push(await validityHandle(split!.id, mySeat));
    const [share, owed, addedUp] = await decrypt(s, meta.app, wanted);
    setPayout({ arrived: (share as bigint) - (owed as bigint), owed: owed as bigint, addedUp: hasVoted ? (addedUp as boolean) : null });
  };

  const open = () => run("Opening your packet", () => readPayout(session!), "open");

  const retry = () =>
    run("Asking the token to send it again", async () => {
      await ensureGas(session!.address);
      try {
        setLastTx(await send(session!, { address: meta.app, abi: appAbi, functionName: "retryPayment", args: [split!.id, BigInt(mySeat)] }));
      } catch (e) {
        if (!wasRefused(e)) throw e;
        throw new Error("The token refused again. Your share is still held for you, so you can try later.");
      }
      await show(await loadSplit(split!.id));
      await readPayout(session!);
    });

  const peek = (from: number) =>
    run(`Asking to open ${name(from)}'s ${split!.paid ? "pay packet" : "ballot"}`, async () => {
      setRefused(null);
      const to = others.find((i) => i !== from) ?? seat;
      const handle = split!.paid ? await shareHandle(split!.id, from) : await ballotHandle(split!.id, from, seat >= 0 && seat !== from ? seat : to);
      try {
        await decrypt(actor(), meta.app, [handle]);
      } catch (e) {
        // Only a permission refusal counts. A cancelled signature or a network fault is just an error.
        if ((e as { code?: string }).code !== "NOT_ENTITLED") throw e;
        return setRefused({ seat: from, handle });
      }
      throw new Error("That opened, and it should not have. Please report this.");
    });

  const another = () => {
    remember(null);
    setPayout(null);
    setRefused(null);
    setGiven([]);
    setLastTx(null);
    setError(null);
    setSplit(undefined);
    findDemoTable().then(show, (e) => setError(reason(e)));
  };

  return {
    isDemo, session, rightChain, split, now, busy, usual, error, lost, payout, refused, sealed, shares, lastTx,
    n, seat, mySeat, others, points, left, closed, everyoneIn, hasVoted, phase, name,
    give, seal, pay, open, retry, peek, another,
    clearRefused: () => setRefused(null),
    startOver: () => setGiven([]),
    retryLoad: () => run("Looking again", refresh),
    useDemoWallet: () => setSession(demoSession()),
    useOwnWallet: () => run("Waiting for your wallet", async () => setSession(await injectedSession())),
    fixChain: () =>
      run("Switching network in your wallet", async () => {
        await switchChain(session!);
        setRightChain(await onRightChain(session!));
      }),
  };
}

export type TableState = ReturnType<typeof useTable>;
