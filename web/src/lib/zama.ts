// The Zama SDK: cleartext on a local node, real FHE through Zama's testnet relayer on chain 97.
import { createConfig } from "@zama-fhe/sdk/viem";
import { cleartext, memoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet, type FheChain, hardhat, sepolia } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import type { Address, Hex } from "viem";
import { isLocal, keyCheckRpcUrl, permitBackdateSeconds, rpcUrl } from "./env";
import { localChain } from "./local-chain.mjs";
import { publicClient, type Session } from "./wallet";

const testnetChain: FheChain = {
  ...bscTestnet,
  network: rpcUrl,
  ...(keyCheckRpcUrl ? { keyVerification: { chain: { ...sepolia, network: keyCheckRpcUrl } } } : {}),
};

const cache = new Map<string, ZamaSDK>();

async function sdkFor(session: Session): Promise<ZamaSDK> {
  const fheChain = isLocal ? await localChain(publicClient, hardhat, rpcUrl) : testnetChain;
  const key = `${session.kind}:${session.address}`;
  let sdk = cache.get(key);
  if (!sdk) {
    sdk = new ZamaSDK(
      createConfig({
        chains: [fheChain] as const,
        publicClient,
        walletClient: session.client,
        storage: memoryStorage,
        relayers: { [fheChain.id]: isLocal ? cleartext() : web() },
      }),
    );
    cache.set(key, sdk);
  }
  return sdk;
}

const warmed = new Set<string>();
/**
 * Loads the encryption code and Zama's public keys before they are needed, by encrypting a practice ballot of
 * zeros. It is never sent to the chain. The first real ballot is then about eight seconds quicker.
 */
export function warmUp(session: Session, contract: Address, entries: number) {
  if (isLocal || warmed.has(session.address)) return;
  warmed.add(session.address);
  encryptPoints(session, contract, Array(entries).fill(0)).catch(() => warmed.delete(session.address));
}

/** Encrypts points as euint8 inputs that only `user` can submit to `contract`. */
export async function encryptPoints(session: Session, contract: Address, points: number[]) {
  const { encryptedValues, inputProof } = await (await sdkFor(session)).encrypt({
    values: points.map((value) => ({ value: BigInt(value), type: "euint8" as const })),
    contractAddress: contract,
    userAddress: session.address,
  });
  return { handles: encryptedValues as Hex[], proof: inputProof as Hex };
}

// The SDK dates a permit with this device's clock and no margin. The chain refuses a permit from its own
// future: a fast device clock does that, and so does a local node that has not mined for a while.
// So the permit is dated by whichever clock is behind, minus a margin.
async function ensurePermit(sdk: ZamaSDK, session: Session, contract: Address) {
  if (await sdk.permits.hasPermit([contract])) return;
  const { timestamp } = await publicClient.getBlock();
  const start = Math.min(Math.floor(Date.now() / 1000), Number(timestamp)) - permitBackdateSeconds;
  const prepared = await sdk.offline.preparePermit({ signer: session.address, contracts: [contract] });
  const eip712 = { ...prepared.eip712, message: { ...prepared.eip712.message, startTimestamp: String(start) } };
  const signature = await session.client.signTypedData({
    ...(eip712 as unknown as Parameters<typeof session.client.signTypedData>[0]),
    account: session.client.account ?? session.address,
  });
  await sdk.permits.registerPermit({ ...prepared, eip712 }, signature);
}

/** Decrypts values this wallet is allowed to read. Anything else throws. */
export async function decrypt(session: Session, contract: Address, handles: Hex[]) {
  const sdk = await sdkFor(session);
  await ensurePermit(sdk, session, contract);
  const values = await sdk.decryption.decryptValues(
    handles.map((encryptedValue) => ({ encryptedValue, contractAddress: contract })),
  );
  return handles.map((h) => (values as Record<string, bigint | boolean>)[h]);
}
