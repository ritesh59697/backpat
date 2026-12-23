// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {console} from "forge-std/console.sol";
import {Base} from "./Base.sol";

/// @dev The largest team must fit in the limits of the real chain.
contract HCUTest is Base {
    function test_largestTeamFitsInOneTransaction() public {
        string memory limits = vm.readFile("config/hcu-limits.json");
        uint256 perTx = vm.parseJsonUint(limits, ".perTransaction");
        uint256 depth = vm.parseJsonUint(limits, ".depth");

        uint256 n = maxMembers;
        uint256 id = _create(_roster(n), PRIZE);
        uint8[] memory entries = new uint8[](n - 1);
        entries[0] = points;
        for (uint256 i = 0; i < n; i++) {
            (externalEuint8[] memory handles, bytes memory proof) = _encrypt(entries, people[i]);
            resetHCU();
            vm.prank(people[i]);
            app.castBallot(id, i, handles, proof);
        }
        _report("castBallot", lastHCU(), perTx, depth);

        resetHCU();
        app.paySplit(id);
        _report("paySplit", lastHCU(), perTx, depth);
    }

    function _report(string memory label, FhevmHCUMeter memory used, uint256 perTx, uint256 depth) private pure {
        console.log(label, "HCU total", used.transaction);
        console.log(label, "HCU depth", used.maxHandle);
        assertLt(used.transaction, perTx);
        assertLt(used.maxHandle, depth);
    }
}
