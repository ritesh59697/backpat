import type { FheChain } from "@zama-fhe/sdk/chains";
import type { PublicClient } from "viem";

export function localChain(client: PublicClient, preset: FheChain, network: string): Promise<FheChain>;
