// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

/// @dev Not a test of Backpat. With ANVIL_RPC_URL set it writes Zama's cleartext stack onto a
///      running anvil node, so the web app can be used locally. Without it, it is skipped.
contract LocalStackTest is TestFhevm {
    function test_writeStackToAnvil() public {
        if (bytes(vm.envOr("ANVIL_RPC_URL", string(""))).length == 0) vm.skip(true);
        FhevmChain memory anvil = getFhevmChain("local", "anvil");
        fhevm.createSelectFork(anvil);
    }
}
