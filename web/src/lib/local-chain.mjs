// The SDK's local preset expects the Hardhat stack's signing domains. Zama's Forge stack uses
// others, so read them from the verifier contracts on the local node.
import { parseAbi } from "viem";

const abi = parseAbi([
  "function eip712Domain() view returns (bytes1, string, string, uint256, address, bytes32, uint256[])",
]);

export async function localChain(client, preset, network) {
  const domain = (address) => client.readContract({ address, abi, functionName: "eip712Domain" });
  const [input, kms] = await Promise.all([
    domain(preset.inputVerifierContractAddress),
    domain(preset.kmsContractAddress),
  ]);
  return {
    ...preset,
    network,
    gatewayChainId: Number(input[3]),
    verifyingContractAddressInputVerification: input[4],
    verifyingContractAddressDecryption: kms[4],
  };
}
