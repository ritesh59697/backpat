// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {Backpat} from "../src/Backpat.sol";
import {MockUSDC, MockConfidentialUSDC} from "../src/mocks/MockTokens.sol";

/// @notice Deploys Backpat. Team sizes and points come from config/split.json.
///         On a local node it also deploys stand in tokens. Anywhere else the confidential
///         token comes from TOKEN_ADDRESS (see testnet.env.example for where to find it).
contract Deploy is Script {
    function run() external {
        string memory cfg = vm.readFile("config/split.json");
        uint8 points = uint8(vm.parseJsonUint(cfg, ".points"));
        uint8 minMembers = uint8(vm.parseJsonUint(cfg, ".minMembers"));
        uint8 maxMembers = uint8(vm.parseJsonUint(cfg, ".maxMembers"));
        uint64 maxVotingTime = uint64(vm.parseJsonUint(cfg, ".maxVotingDays") * 1 days);
        bool local = block.chainid == 31337;

        // A testnet run can sign with the test wallet in the environment, so no key is typed on the command line.
        // Without it, forge signs with whatever the command line names.
        string memory phrase = local ? "" : vm.envOr("SEED_MNEMONIC", string(""));
        if (bytes(phrase).length > 0) vm.startBroadcast(vm.deriveKey(phrase, 0));
        else vm.startBroadcast();
        address token = local ? address(new MockConfidentialUSDC(new MockUSDC())) : vm.envAddress("TOKEN_ADDRESS");
        Backpat app = new Backpat(IERC7984ERC20Wrapper(token), points, minMembers, maxMembers, maxVotingTime);
        vm.stopBroadcast();

        string memory key = "deployment";
        vm.serializeUint(key, "chainId", block.chainid);
        vm.serializeUint(key, "deployBlock", block.number);
        string memory json = vm.serializeAddress(key, "app", address(app));
        vm.writeJson(json, string.concat("deployments/", vm.toString(block.chainid), ".json"));
        console.log("Backpat", address(app));
    }
}
