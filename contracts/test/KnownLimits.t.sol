// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Backpat} from "../src/Backpat.sol";
import {Base} from "./Base.sol";

/// @dev Limits of the deployed contract, found in the second self review (23 December 2026).
///      Each test passes because the limit is real. They are written down in docs/SPEC.md.
contract KnownLimitsTest is Base {
    /// @dev What a seat received, in units. The member works this out from the share they can open.
    function _units(uint256 id, uint256 seat) private returns (uint256) {
        return _share(id, seat, people[seat]) / app.getSplit(id).unit;
    }

    function _ballot(uint256 n, uint8 first, uint8 second) private pure returns (uint8[] memory entries) {
        entries = new uint8[](n - 1);
        (entries[0], entries[1]) = (first, second);
    }

    // --- a bad ballot does not show in any team ------------------------------------------------

    /// @dev Fixed: a replaced ballot uses whole points, so every share looks like valid ballots.
    function test_inATeamOfFourABadBallotLeavesNoTrace() public {
        for (uint256 bad = 0; bad <= 2; bad++) {
            uint256 id = _create(_roster(4), 1200e6);
            _vote(id, 0, people[0], _list(40, 30, 30));
            _vote(id, 1, people[1], bad > 0 ? _list(90, 90, 90) : _list(20, 40, 40));
            _vote(id, 2, people[2], bad > 1 ? _list(0, 0, 0) : _list(10, 45, 45));
            _vote(id, 3, people[3], _list(70, 20, 10));
            app.paySplit(id);
            for (uint256 q = 0; q < 4; q++) assertEq(_units(id, q) % 3, 0, "no trace of a bad ballot");
        }
    }

    function test_inTeamsOfThreeAndFiveABadBallotLeavesNoTrace() public {
        for (uint256 n = 3; n <= 5; n += 2) {
            uint256 id = _create(_roster(n), 1200e6);
            for (uint256 i = 0; i < n; i++) {
                _vote(id, i, people[i], i == 1 ? _ballot(n, 90, 90) : _ballot(n, 60, 40));
            }
            app.paySplit(id);
            for (uint256 i = 0; i < n; i++) {
                assertEq(_units(id, i) % (n - 1), 0);
            }
        }
    }

    // --- people who stay silent do not hide anyone -------------------------------------------

    function test_withThreeBallotsInATeamOfFiveTwoVotersCanReadTheThird() public {
        uint256 id = _create(_roster(5), 1000e6);
        _vote(id, 0, people[0], _ballot(5, 60, 40));
        uint8[] memory ben = _ballot(5, 55, 45);
        _vote(id, 1, people[1], ben);
        uint8[] memory cleo = _ballot(5, 37, 63); // 37 to ana, 63 to ben
        _vote(id, 2, people[2], cleo);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);

        // Ana and ben show each other their ballots and shares. Two silent seats are a known number.
        uint256 silent = 2 * uint256(points);
        assertEq((_units(id, 0) - silent) / 4 - ben[0], cleo[0], "what cleo gave ana");
        assertEq((_units(id, 1) - silent) / 4 - 60, cleo[1], "what cleo gave ben");
    }

    // --- an open seat belongs to whoever comes first -----------------------------------------

    function test_anOutsiderWithSeveralWalletsCanSweepOpenSeats() public {
        address[] memory roster = _roster(5);
        (roster[2], roster[3], roster[4]) = (address(0), address(0), address(0));
        uint256 id = _create(roster, 1000e6);
        // Three wallets of one stranger sit down and give each other everything.
        address[3] memory stranger = [people[5], makeAddr("second wallet"), makeAddr("third wallet")];
        uint8[] memory entries = new uint8[](4);
        (entries[2], entries[3]) = (50, 50);
        for (uint256 i = 0; i < 3; i++) {
            _vote(id, 2 + i, stranger[i], entries);
        }
        // The two real members split their points evenly.
        for (uint256 i = 0; i < 2; i++) {
            uint8[] memory even = new uint8[](4);
            (even[0], even[1], even[2], even[3]) = (25, 25, 25, 25);
            _vote(id, i, people[i], even);
        }
        app.paySplit(id);
        uint256 swept = _balance(stranger[0]) + _balance(stranger[1]) + _balance(stranger[2]);
        assertEq(swept, 900e6, "nine tenths of the prize");
    }

    // --- ideas that did not hold -------------------------------------------------------------

    /// @dev If wrapping could mint nothing without failing, a table without money would be paid
    ///      from the other tables. The wrapper refuses instead.
    function test_aFullTokenCannotCreateATableWithoutMoney() public {
        uint256 id = _create(_roster(3), 600e6);
        usdc.mint(address(cusdc), type(uint64).max - usdc.balanceOf(address(cusdc)));
        address[] memory roster = _roster(3);
        vm.prank(funder);
        vm.expectRevert();
        app.createSplit(roster, 600e6, uint64(block.timestamp + 1 days));
        assertEq(app.splitCount(), id + 1);
        assertEq(_balance(address(app)), 600e6);
    }

    /// @dev A caller picks the gas. Whatever they pick, either nothing happens or every share is
    ///      paid or still owed in full.
    function testFuzz_aCallerCannotLoseAShareByStarvingTheGas(uint256 gasLimit) public {
        uint256 id = _create(_roster(5), 1000e6);
        vm.warp(block.timestamp + 1 days);
        gasLimit = bound(gasLimit, 200_000, 6_000_000);
        (bool ok,) = address(app).call{gas: gasLimit}(abi.encodeCall(app.paySplit, (id)));
        assertEq(app.getSplit(id).paid, ok);
        if (!ok) return;
        for (uint256 i = 0; i < 5; i++) {
            if (app.isUnpaid(id, i)) app.retryPayment(id, i);
            assertEq(_balance(people[i]), 200e6);
        }
        assertEq(_balance(address(app)), 0);
    }
}
