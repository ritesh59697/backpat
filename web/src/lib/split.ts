import { ZamaError } from "@zama-fhe/sdk";
import { type Address, type Hex, zeroAddress } from "viem";
import { appAbi, demoTableIds, deployment, tokenAbi, underlyingAbi } from "./contracts";
import { gasMarginPercent } from "./env";
import { gasWithMargin } from "./gas.mjs";
import { publicClient, type Session } from "./wallet";

export type Split = {
  id: bigint;
  funder: Address;
  deadline: bigint;
  votes: number;
  paid: boolean;
  prize: bigint;
  members: Address[];
  voted: boolean[];
  /** Set after payment when the token refused a seat outright. */
  isUnpaid?: boolean[];
};

export type Meta = {
  app: Address;
  token: Address;
  underlying: Address;
  points: number;
  minMembers: number;
  maxMembers: number;
  minBallots: number;
  maxVotingSeconds: bigint;
  decimals: number;
  rate: bigint;
  symbol: string;
  observers: Address[] | null;
};

const app = () => deployment!.app;

function read<T>(address: Address, abi: typeof appAbi, functionName: string, args: unknown[] = []): Promise<T> {
  return publicClient.readContract({ address, abi, functionName, args }) as Promise<T>;
}

export async function loadMeta(): Promise<Meta> {
  const [token, underlying, points, minMembers, maxMembers, minBallots, maxVotingSeconds] = await Promise.all([
    read<Address>(app(), appAbi, "token"),
    read<Address>(app(), appAbi, "underlying"),
    read<number>(app(), appAbi, "points"),
    read<number>(app(), appAbi, "minMembers"),
    read<number>(app(), appAbi, "maxMembers"),
    read<number>(app(), appAbi, "MIN_BALLOTS"),
    read<bigint>(app(), appAbi, "maxVotingTime"),
  ]);
  const [decimals, symbol, rate] = await Promise.all([
    read<number>(underlying, underlyingAbi, "decimals"),
    read<string>(underlying, underlyingAbi, "symbol"),
    read<bigint>(token, tokenAbi, "rate"),
  ]);
  // Zama's token lets its owner name observers who can read amounts. Show the live list.
  const observers = await read<Address[]>(
    token,
    [{ type: "function", name: "observers", stateMutability: "view", inputs: [], outputs: [{ type: "address[]" }] }],
    "observers",
  ).catch(() => null);
  return { app: app(), token, underlying, points, minMembers, maxMembers, minBallots, maxVotingSeconds, decimals, rate, symbol, observers };
}

export const NO_TABLE = "There is no table with that number.";

export async function loadSplit(id: bigint): Promise<Split> {
  const s = await read<Omit<Split, "id" | "voted">>(app(), appAbi, "getSplit", [id]);
  const voted = await Promise.all(s.members.map((_, seat) => read<boolean>(app(), appAbi, "hasVoted", [id, BigInt(seat)])));
  const isUnpaid = s.paid ? await Promise.all(s.members.map((_, seat) => read<boolean>(app(), appAbi, "isUnpaid", [id, BigInt(seat)]))) : undefined;
  return { ...s, id, members: [...s.members], voted, isUnpaid };
}

/** One of our demo tables that still has its open seat. Picked at random, so two visitors rarely want the same one. */
export async function findDemoTable(): Promise<Split | null> {
  const [{ timestamp }, ...tables] = await Promise.all([publicClient.getBlock(), ...demoTableIds.map(loadSplit)]);
  const free = tables.filter((s) => s.members.includes(zeroAddress) && !s.paid && s.deadline > timestamp && s.votes === s.members.length - 1);
  return free[Math.floor(Math.random() * free.length)] ?? null;
}

export const ballotHandle = (id: bigint, from: number, to: number) =>
  read<Hex>(app(), appAbi, "ballotHandle", [id, BigInt(from), BigInt(to)]);
export const shareHandle = (id: bigint, seat: number) => read<Hex>(app(), appAbi, "shareHandle", [id, BigInt(seat)]);
export const owedHandle = (id: bigint, seat: number) => read<Hex>(app(), appAbi, "owedHandle", [id, BigInt(seat)]);
export const validityHandle = (id: bigint, seat: number) => read<Hex>(app(), appAbi, "validityHandle", [id, BigInt(seat)]);

/** Sends a transaction and waits for it. Simulates first so a refusal shows its reason. */
export async function send(
  session: Session,
  call: { address: Address; abi: typeof appAbi; functionName: string; args: unknown[] },
): Promise<Hex> {
  const account = session.client.account!;
  const { request } = await publicClient.simulateContract({ ...call, account });
  const gas = await gasWithMargin(publicClient, { ...call, account }, gasMarginPercent);
  const hash = await session.client.writeContract({ ...request, gas });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    // Somebody was faster in the same block. Asking again gives the real reason.
    await publicClient.simulateContract({ ...call, account });
    throw new Error("The transaction failed onchain. Please try again.");
  }
  return hash;
}

/** The name of the contract error, or the short message, from whatever was thrown. */
export function errorCode(error: unknown): string {
  const e = error as { shortMessage?: string; message?: string; cause?: { data?: { errorName?: string }; reason?: string } };
  return e.cause?.data?.errorName ?? e.cause?.reason ?? e.shortMessage ?? e.message ?? String(error);
}

/** The contract, or the token behind it, said no. */
export const wasRefused = (error: unknown) => (error as { cause?: { name?: string } }).cause?.name === "ContractFunctionRevertedError";

const words: Record<string, string> = {
  NotYourSeat: "That seat belongs to another wallet.",
  AlreadyInTeam: "This wallet already has a seat at this table.",
  AlreadyVoted: "This seat has already sealed its ballot. A ballot cannot be changed.",
  AlreadyPaid: "This table is already paid.",
  VotingClosed: "Voting has closed for this table.",
  VotingOpen: "Some ballots are still missing and the deadline has not passed yet.",
  DeadlineTooFar: "That is too many days. Pick a closer deadline.",
  DeadlineInPast: "The deadline has to be in the future.",
  DuplicateMember: "The same wallet is in the team twice.",
  PrizeTooSmall: "That prize is too small to split.",
  NothingToRetry: "Nothing is owed to this seat.",
  NoSuchSplit: NO_TABLE,
};

/** One plain sentence a person can act on. */
export function reason(error: unknown): string {
  // The screen gets a plain sentence. The real cause stays here.
  console.error(error);
  const code = errorCode(error);
  if (words[code]) return words[code];
  if (/rejected|denied/i.test(code)) return "You said no in your wallet. Nothing was sent.";
  if (error instanceof ZamaError) return "That did not go through. Nothing is lost. Wait a few seconds and try again. If it happens twice, reload the page.";
  if (/HTTP request failed|fetch|network|timed? ?out/i.test(code)) return "The test chain did not answer. Nothing is lost, so try again.";
  if (wasRefused(error)) return "The contract refused this step, so nothing was sent.";
  return code;
}

/** A demo table that has been paid, for a visitor who comes when every seat is taken. */
export async function findPaidDemoTable(): Promise<bigint | null> {
  const tables = await Promise.all(demoTableIds.map(loadSplit));
  return tables.filter((t) => t.paid).at(-1)?.id ?? null;
}
