// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {console} from "forge-std/console.sol";
import {externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {Backpat} from "../src/Backpat.sol";
import {MockUSDC} from "../src/mocks/MockTokens.sol";

interface IDenyList {
    function owner() external view returns (address);
    function blockUser(address who) external;
    function unblockUser(address who) external;
}

/// @dev The whole flow on a fork of BSC testnet, against Zama's real test token contracts.
///      The fork swaps the protocol for a cleartext stack, so this proves the interfaces fit,
///      not that values are hidden. Skipped unless both variables are set.
contract ForkTest is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

    function _deploy(IERC7984ERC20Wrapper token) private returns (Backpat) {
        string memory cfg = vm.readFile("config/split.json");
        return new Backpat(
            token,
            uint8(vm.parseJsonUint(cfg, ".points")),
            uint8(vm.parseJsonUint(cfg, ".minMembers")),
            uint8(vm.parseJsonUint(cfg, ".maxMembers")),
            uint64(vm.parseJsonUint(cfg, ".maxVotingDays") * 1 days)
        );
    }

    /// @dev The HCU of settling the largest team with the real token, against the chain's limits.
    function test_largestTeamSettlesWithinLimitsOnTheRealToken() public {
        if (bytes(vm.envOr("BSC_TESTNET_RPC_URL", string(""))).length == 0) vm.skip(true);
        if (vm.envOr("TOKEN_ADDRESS", address(0)) == address(0)) vm.skip(true);

        fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        forkUnknownDefaultEuint64(0);

        IERC7984ERC20Wrapper token = IERC7984ERC20Wrapper(vm.envAddress("TOKEN_ADDRESS"));
        MockUSDC usdc = MockUSDC(token.underlying());
        Backpat app = _deploy(token);
        uint256 n = app.maxMembers();

        address[] memory team = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            team[i] = makeAddr(string.concat("fork member ", vm.toString(i)));
        }
        address funder = makeAddr("fork funder");
        uint256 amount = 1000 * 10 ** usdc.decimals();
        usdc.mint(funder, amount);
        vm.startPrank(funder);
        usdc.approve(address(app), amount);
        uint256 id = app.createSplit(team, amount, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        for (uint256 i = 0; i < n; i++) {
            TypedValue[] memory values = new TypedValue[](n - 1);
            for (uint256 k = 0; k < n - 1; k++) {
                values[k] = tvUint8(k == 0 ? app.points() : 0);
            }
            EncryptedInput memory input = encryptValues(values, address(app), team[i]);
            externalEuint8[] memory entries = new externalEuint8[](n - 1);
            for (uint256 k = 0; k < n - 1; k++) {
                entries[k] = input.externalEuint8At(k);
            }
            vm.prank(team[i]);
            app.castBallot(id, i, entries, input._ip);
        }

        resetHCU();
        app.paySplit(id);
        uint256 total = lastHCU().transaction;
        uint256 depth = lastHCU().maxHandle;
        console.log("real token paySplit HCU total", total);
        console.log("real token paySplit HCU depth", depth);
        string memory limits = vm.readFile("config/hcu-limits.json");
        assertLt(total, vm.parseJsonUint(limits, ".perTransaction"));
        assertLt(depth, vm.parseJsonUint(limits, ".depth"));
        for (uint256 i = 0; i < n; i++) {
            assertFalse(app.isUnpaid(id, i));
        }
    }

    /// @dev The owner of Zama's token can block a wallet. That share waits, and the others are paid.
    function test_aMemberTheRealTokenBlocksIsPaidOnceUnblocked() public {
        if (bytes(vm.envOr("BSC_TESTNET_RPC_URL", string(""))).length == 0) vm.skip(true);
        if (vm.envOr("TOKEN_ADDRESS", address(0)) == address(0)) vm.skip(true);

        fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        forkUnknownDefaultEuint64(0);

        IERC7984ERC20Wrapper token = IERC7984ERC20Wrapper(vm.envAddress("TOKEN_ADDRESS"));
        MockUSDC usdc = MockUSDC(token.underlying());
        Backpat app = _deploy(token);
        address[] memory team = new address[](3);
        for (uint256 i = 0; i < 3; i++) {
            team[i] = makeAddr(string.concat("fork member ", vm.toString(i)));
        }
        uint256 amount = 600 * 10 ** usdc.decimals();
        deal(address(usdc), address(this), amount);
        usdc.approve(address(app), amount);
        uint256 id = app.createSplit(team, amount, uint64(block.timestamp + 1 days));

        address tokenOwner = IDenyList(address(token)).owner();
        vm.prank(tokenOwner);
        IDenyList(address(token)).blockUser(team[1]);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        assertFalse(app.isUnpaid(id, 0));
        assertTrue(app.isUnpaid(id, 1), "held");
        assertFalse(app.isUnpaid(id, 2));
        assertEq(plaintextOf(token.confidentialBalanceOf(address(app))), amount / 3);

        vm.expectRevert();
        app.retryPayment(id, 1);
        vm.prank(tokenOwner);
        IDenyList(address(token)).unblockUser(team[1]);
        app.retryPayment(id, 1);
        assertFalse(app.isUnpaid(id, 1));
        assertEq(plaintextOf(token.confidentialBalanceOf(team[1])), amount / 3);
        assertEq(plaintextOf(token.confidentialBalanceOf(address(app))), 0);
    }

    /// @dev Nobody can open a table without money by filling the real token to its limit first.
    function test_aFullRealTokenRefusesANewTable() public {
        if (bytes(vm.envOr("BSC_TESTNET_RPC_URL", string(""))).length == 0) vm.skip(true);
        if (vm.envOr("TOKEN_ADDRESS", address(0)) == address(0)) vm.skip(true);

        fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        forkUnknownDefaultEuint64(0);

        IERC7984ERC20Wrapper token = IERC7984ERC20Wrapper(vm.envAddress("TOKEN_ADDRESS"));
        MockUSDC usdc = MockUSDC(token.underlying());
        Backpat app = _deploy(token);
        address[] memory team = new address[](3);
        for (uint256 i = 0; i < 3; i++) {
            team[i] = makeAddr(string.concat("fork member ", vm.toString(i)));
        }
        uint256 amount = 600 * 10 ** usdc.decimals();
        deal(address(usdc), address(this), amount);
        usdc.approve(address(app), amount);
        deal(address(usdc), address(token), type(uint64).max * token.rate());
        vm.expectRevert(bytes4(keccak256("ERC7984TotalSupplyOverflow()")));
        app.createSplit(team, amount, uint64(block.timestamp + 1 days));
        assertEq(app.splitCount(), 0);
    }

    function test_wholeFlowAgainstTheRealTestToken() public {
        if (bytes(vm.envOr("BSC_TESTNET_RPC_URL", string(""))).length == 0) vm.skip(true);
        if (vm.envOr("TOKEN_ADDRESS", address(0)) == address(0)) vm.skip(true);

        fhevm.createSelectFork(getFhevmChain("bnb_smart_chain_testnet"));
        // Values the live chain computed before the fork, such as the total supply.
        forkUnknownDefaultEuint64(0);

        IERC7984ERC20Wrapper token = IERC7984ERC20Wrapper(vm.envAddress("TOKEN_ADDRESS"));
        MockUSDC usdc = MockUSDC(token.underlying()); // same open mint as Zama's USDCMock
        Backpat app = _deploy(token);

        address funder = makeAddr("fork funder");
        address[] memory team = new address[](3);
        uint256[] memory keys = new uint256[](3);
        (team[0], keys[0]) = makeAddrAndKey("fork ana");
        (team[1], keys[1]) = makeAddrAndKey("fork ben");
        (team[2], keys[2]) = makeAddrAndKey("fork cleo");

        uint256 amount = 600 * 10 ** usdc.decimals();
        usdc.mint(funder, amount);
        vm.startPrank(funder);
        usdc.approve(address(app), amount);
        uint256 id = app.createSplit(team, amount, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        uint8[2][3] memory ballots = [[70, 30], [60, 40], [50, 50]];
        for (uint256 i = 0; i < 3; i++) {
            TypedValue[] memory values = new TypedValue[](2);
            values[0] = tvUint8(ballots[i][0]);
            values[1] = tvUint8(ballots[i][1]);
            EncryptedInput memory input = encryptValues(values, address(app), team[i]);
            externalEuint8[] memory entries = new externalEuint8[](2);
            entries[0] = input.externalEuint8At(0);
            entries[1] = input.externalEuint8At(1);
            vm.prank(team[i]);
            app.castBallot(id, i, entries, input._ip);
        }
        app.paySplit(id);

        // Points received: ana 110, ben 120, cleo 70, out of 300.
        uint64[3] memory expected = [uint64(220e6), 240e6, 140e6];
        for (uint256 i = 0; i < 3; i++) {
            assertFalse(app.isUnpaid(id, i));
            assertEq(decrypt(app.shareHandle(id, i), address(app), keys[i]), expected[i]);
            assertEq(decrypt(app.owedHandle(id, i), address(app), keys[i]), 0, "everything arrived");
            assertEq(decrypt(token.confidentialBalanceOf(team[i]), address(token), keys[i]), expected[i]);
        }
    }
}
