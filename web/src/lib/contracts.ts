import type { Abi, Address } from "viem";
import generated from "../generated/contracts.json";
import demoTables from "../generated/demo.json";
import { chainId } from "./env";

type Deployment = { app: Address; chainId: number; deployBlock: number };

export const appAbi = generated.app as Abi;
export const tokenAbi = generated.token as Abi;
export const underlyingAbi = generated.underlying as Abi;
export const deployment = (generated.deployments as unknown as Record<string, Deployment>)[String(chainId)];

/** The demo tables our own script set up on this deployment. Nobody else can add one. */
const demo = (demoTables as unknown as Record<string, { app: Address; tables: string[] }>)[String(chainId)];
export const demoTableIds: bigint[] =
  demo && deployment && demo.app.toLowerCase() === deployment.app.toLowerCase() ? demo.tables.map(BigInt) : [];
