// Checks the real FHE path on BSC testnet without a wallet, funds or a deployment:
// encrypt points through Zama's live relayer, then ask the live chain (read only) whether its
// executor accepts the input proof.
//
//   VITE_RPC_URL=<BSC testnet RPC> VITE_KEY_CHECK_RPC_URL=<Sepolia RPC> node scripts/check-testnet.mjs
import { createConfig } from "@zama-fhe/sdk/viem";
import { memoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as fheBscTestnet, sepolia as fheSepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const rpcUrl = process.env.VITE_RPC_URL;
const keyCheck = process.env.VITE_KEY_CHECK_RPC_URL;
if (!rpcUrl || !keyCheck) throw new Error("Set VITE_RPC_URL and VITE_KEY_CHECK_RPC_URL (see .env.example).");

const transport = http(rpcUrl);
const publicClient = createPublicClient({ chain: bscTestnet, transport });
// Throwaway addresses. Nothing is signed or sent.
const someone = () => privateKeyToAccount(generatePrivateKey());
const user = someone();
const contract = someone().address;

const chain = {
  ...fheBscTestnet,
  network: rpcUrl,
  keyVerification: { chain: { ...fheSepolia, network: keyCheck } },
};
const sdk = new ZamaSDK(
  createConfig({
    chains: [chain],
    publicClient,
    walletClient: createWalletClient({ account: user, chain: bscTestnet, transport }),
    storage: memoryStorage,
    relayers: { [chain.id]: node() },
  }),
);

const started = Date.now();
const points = [50n, 30n, 20n];
const { encryptedValues, inputProof } = await sdk.encrypt({
  values: points.map((value) => ({ value, type: "euint8" })),
  contractAddress: contract,
  userAddress: user.address,
});
console.log(`relayer encrypted ${encryptedValues.length} values in ${((Date.now() - started) / 1000).toFixed(1)}s`);

const executor = await publicClient.readContract({
  address: chain.aclContractAddress,
  abi: parseAbi(["function getFHEVMExecutorAddress() view returns (address)"]),
  functionName: "getFHEVMExecutorAddress",
});
const euint8 = 2; // FheType.Uint8
for (const handle of encryptedValues) {
  await publicClient.simulateContract({
    account: contract,
    address: executor,
    abi: parseAbi(["function verifyInput(bytes32, address, bytes, uint8) returns (bytes32)"]),
    functionName: "verifyInput",
    args: [handle, user.address, inputProof, euint8],
  });
}
console.log(`the live executor ${executor} accepted the input proof for all ${encryptedValues.length} values`);
sdk.terminate?.();
process.exit(0); // the SDK worker pool would otherwise keep Node alive
