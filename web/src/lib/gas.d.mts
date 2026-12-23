import type { PublicClient } from "viem";

export function gasWithMargin(client: PublicClient, call: object, marginPercent: number): Promise<bigint>;
