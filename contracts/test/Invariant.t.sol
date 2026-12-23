// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {console} from "forge-std/console.sol";
import {Backpat} from "../src/Backpat.sol";
import {Base} from "./Base.sol";

/// @dev Random creates, votes and payments in any order. The contract must always hold exactly
///      the prizes of the splits that are not paid yet.
contract InvariantTest is Base {
    uint256 public held;
    uint256 public paidSplits;

    function setUp() public override {
        super.setUp();
        bytes4[] memory selectors = new bytes4[](4);
        selectors[0] = this.create.selector;
        selectors[1] = this.vote.selector;
        selectors[2] = this.pay.selector;
        selectors[3] = this.pass.selector;
        targetSelector(FuzzSelector({addr: address(this), selectors: selectors}));
        targetContract(address(this));
    }

    function create(uint8 sizeSeed, uint64 amount) external {
        if (app.splitCount() >= 4) return;
        uint256 n = bound(sizeSeed, minMembers, maxMembers);
        uint256 id = _create(_roster(n), bound(amount, 10e6, 10_000e6));
        held += app.getSplit(id).prize;
    }

    function vote(uint256 idSeed, uint8 seatSeed, uint8 give) external {
        if (app.splitCount() == 0) return;
        uint256 id = idSeed % app.splitCount();
        Backpat.Split memory s = app.getSplit(id);
        uint256 seat = seatSeed % s.members.length;
        if (s.paid || block.timestamp >= s.deadline || app.hasVoted(id, seat)) return;
        uint8[] memory entries = new uint8[](s.members.length - 1);
        entries[0] = give; // often invalid, which must not matter to the money
        if (give <= points) entries[1] = points - give;
        _vote(id, seat, s.members[seat], entries);
    }

    function pay(uint256 idSeed) external {
        if (app.splitCount() == 0) return;
        uint256 id = idSeed % app.splitCount();
        Backpat.Split memory s = app.getSplit(id);
        if (s.paid || (s.votes < s.members.length && block.timestamp < s.deadline)) return;
        app.paySplit(id);
        uint256 paid;
        for (uint256 seat = 0; seat < s.members.length; seat++) {
            paid += plaintextOf(app.shareHandle(id, seat));
            assertEq(plaintextOf(app.owedHandle(id, seat)), 0, "nothing still owed");
        }
        assertEq(paid, s.prize, "a paid split paid exactly its prize");
        held -= s.prize;
        paidSplits++;
    }

    function pass(uint32 time) external {
        vm.warp(block.timestamp + bound(time, 1 hours, 2 days));
    }

    /// @dev Shows that the random runs really reach payment.
    function afterInvariant() public view {
        console.log("splits created", app.splitCount(), "paid", paidSplits);
    }

    function invariant_contractHoldsExactlyTheUnpaidPrizes() public {
        (, uint64 balance) = tryPlaintextOf(cusdc.confidentialBalanceOf(address(app)));
        assertEq(balance, held);
    }
}
