// The table as the chain holds it. Every code here is read from the contract. When there is nothing, we say so.
import type { Hex } from "viem";
import type { TableState } from "../lib/useTable";

const isEmpty = (handle?: Hex) => !handle || /^0x0*$/.test(handle);

export function ChainCodes({ t, i }: { t: TableState; i: number }) {
  const mine = i === t.seat;
  const ballot = (from: number, to: number) => t.sealed.find((s) => s.from === from && s.to === to)?.handle;
  const rows: [string, Hex | undefined][] =
    t.seat < 0
      ? t.others.filter((to) => to !== i).map((to) => [`To ${t.name(to)}`, ballot(i, to)])
      : mine
        ? []
        : [
            ["You gave", ballot(t.seat, i)],
            ["They gave", ballot(i, t.seat)],
          ];
  if (t.split!.paid) rows.push([mine ? "Your pay" : "Their pay", t.shares[i]]);
  if (rows.length === 0) return <p className="codes-none">No code here. Nobody can give points to themselves.</p>;
  return (
    <dl className={t.seat < 0 ? "codes outside" : "codes"}>
      {rows.map(([what, handle]) => (
        <div key={what}>
          <dt>{what}</dt>
          <dd>{isEmpty(handle) ? "Nothing yet" : <code title={handle}>{handle}</code>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ChainFloor({ t }: { t: TableState }) {
  const split = t.split!;
  const [title, text] =
    t.phase === "give"
      ? ["Nothing from you yet", `Your points are only on your screen until you seal them. ${split.votes ? "The codes above are what your teammates sealed." : "Nobody else has sealed a ballot yet."}`]
      : split.votes === 0
        ? ["No ballots yet", "Nobody has sealed a ballot, so the chain holds no points for this table."]
        : split.paid
          ? ["Paid, and still secret", "Everyone can see that the prize went out. The points and the shares are only codes, and a share opens only for its owner."]
          : [
              t.hasVoted ? "Your points are codes now" : "Points are only codes here",
              "Everyone can see who sealed a ballot. Nobody has permission to open one, not even the person who wrote it.",
            ];
  return (
    <div className="row">
      <div className="notice-text">
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}
