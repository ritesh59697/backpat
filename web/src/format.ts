import { formatUnits, zeroAddress } from "viem";
import demo from "../scripts/demo-table.json";
import type { Meta, Split } from "./lib/split";

export const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;

/** A confidential token amount, shown in units of the plain token. */
export const money = (meta: Meta, amount: bigint) =>
  Number(formatUnits(amount * meta.rate, meta.decimals)).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** The same with every digit, for a promise about an exact amount. */
export const exactMoney = (meta: Meta, amount: bigint) =>
  Number(formatUnits(amount * meta.rate, meta.decimals)).toLocaleString("en-US", { maximumFractionDigits: meta.decimals });

export function seatName(split: Split, seat: number, mine: number, isDemo: boolean): string {
  if (seat === mine) return "You";
  if (split.members[seat] === zeroAddress) return "Open seat";
  if (isDemo && demo.teammates[seat]) return demo.teammates[seat]!;
  return `Teammate ${seat + 1}`;
}

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

/** "in 7 days", rounded to the nearest unit and never less than a minute. */
export function timeLeft(from: bigint, to: bigint): string {
  const seconds = Number(to - from);
  const [unit, size] = units.find(([, s]) => seconds >= s * 0.95) ?? ["minute", 60];
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(Math.max(1, Math.round(seconds / size)), unit);
}
