// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint8, euint64, euint16, ebool, FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Backpat} from "../src/Backpat.sol";
import {Base} from "./Base.sol";

interface IAclView {
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
}

contract BackpatTest is Base {
    // --- create -----------------------------------------------------------

    function test_prizeIsPublicAndRoundedToSplitExactly() public {
        uint256 before = usdc.balanceOf(funder);
        uint256 id = _create(_roster(4), 1000e6 + 1199); // D = 100 * 3 * 4 = 1200
        Backpat.Split memory s = app.getSplit(id);
        assertEq(s.prize % 1200, 0);
        assertEq(uint256(s.unit) * 1200, s.prize);
        assertEq(before - usdc.balanceOf(funder), s.prize, "only the rounded prize is pulled");
        assertEq(_balance(address(app)), s.prize, "the prize is wrapped at once");
        assertEq(usdc.balanceOf(address(app)), 0);
    }

    function test_rejectsBadSplits() public {
        address[] memory two = _roster(2);
        address[] memory six = _roster(6);
        address[] memory dup = _roster(3);
        dup[2] = dup[0];
        uint64 later = uint64(block.timestamp + 1);

        vm.startPrank(funder);
        vm.expectRevert(Backpat.BadTeamSize.selector);
        app.createSplit(two, PRIZE, later);
        vm.expectRevert(Backpat.BadTeamSize.selector);
        app.createSplit(six, PRIZE, later);
        vm.expectRevert(abi.encodeWithSelector(Backpat.DuplicateMember.selector, dup[0]));
        app.createSplit(dup, PRIZE, later);
        vm.expectRevert(Backpat.DeadlineInPast.selector);
        app.createSplit(_roster(3), PRIZE, uint64(block.timestamp));
        vm.expectRevert(Backpat.DeadlineTooFar.selector);
        app.createSplit(_roster(3), PRIZE, uint64(block.timestamp + maxVotingTime + 1));
        vm.expectRevert(Backpat.PrizeTooSmall.selector);
        app.createSplit(_roster(3), 599, later); // D = 600
        vm.expectRevert(Backpat.PrizeTooLarge.selector);
        app.createSplit(_roster(3), type(uint128).max, later);
        vm.stopPrank();
    }

    function test_rejectsBadConfig() public {
        vm.expectRevert(Backpat.BadConfig.selector);
        new Backpat(cusdc, 0, 3, 5, 1 days);
        vm.expectRevert(Backpat.BadConfig.selector);
        new Backpat(cusdc, 100, 2, 5, 1 days);
        vm.expectRevert(Backpat.BadConfig.selector);
        new Backpat(cusdc, 100, 4, 3, 1 days);
        vm.expectRevert(Backpat.BadConfig.selector);
        new Backpat(cusdc, 255, 3, 18, 1 days); // 255 * 17 * 17 does not fit in 16 bits
        vm.expectRevert(Backpat.BadConfig.selector);
        new Backpat(cusdc, 100, 3, 5, 0);
    }

    // --- the payout math ---------------------------------------------------

    function test_fourMembersArePaidByTheirTotals() public {
        uint256 id = _create(_roster(4), 1200e6);
        _vote(id, 0, people[0], _list(50, 30, 20)); // to ben, cleo, dev
        _vote(id, 1, people[1], _list(40, 40, 20)); // to ana, cleo, dev
        _vote(id, 2, people[2], _list(60, 20, 20)); // to ana, ben, dev
        _vote(id, 3, people[3], _list(100, 0, 0)); // to ana, ben, cleo
        app.paySplit(id);

        // Points received: ana 200, ben 70, cleo 70, dev 60, out of 400.
        assertEq(_share(id, 0, people[0]), 600e6);
        assertEq(_share(id, 1, people[1]), 210e6);
        assertEq(_share(id, 2, people[2]), 210e6);
        assertEq(_share(id, 3, people[3]), 180e6);
        for (uint256 i = 0; i < 4; i++) {
            assertEq(_balance(people[i]), _share(id, i, people[i]), "the token moved what the share says");
        }
        assertEq(_balance(address(app)), 0, "nothing left");
    }

    function test_threeAndFiveMembers() public {
        uint256 three = _create(_roster(3), 600e6);
        _vote(three, 0, people[0], _list(100, 0));
        _vote(three, 1, people[1], _list(100, 0));
        _vote(three, 2, people[2], _list(50, 50));
        app.paySplit(three);
        assertEq(_share(three, 0, people[0]), 300e6);
        assertEq(_share(three, 1, people[1]), 300e6);
        assertEq(_share(three, 2, people[2]), 0, "nobody gave cleo a point");

        uint256 five = _create(_roster(5), 500e6);
        uint8[] memory even = new uint8[](4);
        (even[0], even[1], even[2], even[3]) = (25, 25, 25, 25);
        for (uint256 i = 0; i < 5; i++) {
            _vote(five, i, people[i], even);
        }
        app.paySplit(five);
        for (uint256 i = 0; i < 5; i++) {
            assertEq(_share(five, i, people[i]), 100e6);
        }
    }

    // --- invalid and missing ballots ----------------------------------------

    function test_aBallotThatDoesNotAddUpCountsAsAnEqualSplit() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(100, 100)); // too much
        _vote(id, 1, people[1], _list(100, 0));
        _vote(id, 2, people[2], _list(100, 0));
        assertFalse(decrypt(app.validityHandle(id, 0), address(app), keys[people[0]]));
        assertTrue(decrypt(app.validityHandle(id, 1), address(app), keys[people[1]]));
        app.paySplit(id);
        // ana's ballot counts 50 and 50. ana gets 200 of 300, ben 50, cleo 50.
        assertEq(_share(id, 0, people[0]), 400e6);
        assertEq(_share(id, 1, people[1]), 100e6);
        assertEq(_share(id, 2, people[2]), 100e6);
    }

    function test_noWrapAroundTrick() public {
        // 200 + 156 is 356, which is 100 in 8 bit arithmetic. The sum is taken in 16 bits.
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(200, 156));
        assertFalse(decrypt(app.validityHandle(id, 0), address(app), keys[people[0]]));
        assertEq(plaintextOf(app.ballotHandle(id, 0, 1)), 100, "equal split units");
        assertEq(plaintextOf(app.ballotHandle(id, 0, 2)), 100);
    }

    function test_missingBallotsCountAsEqualAfterTheDeadline() public {
        uint256 id = _create(_roster(4), 1200e6);
        _vote(id, 0, people[0], _list(100, 0, 0));
        _vote(id, 1, people[1], _list(0, 100, 0));
        _vote(id, 2, people[2], _list(0, 100, 0));
        vm.expectRevert(Backpat.VotingOpen.selector);
        app.paySplit(id);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        // Units of 1200. dev did not vote, so ana, ben and cleo get 100 each from that seat.
        assertEq(_share(id, 0, people[0]), 100e6);
        assertEq(_share(id, 1, people[1]), 700e6);
        assertEq(_share(id, 2, people[2]), 400e6);
        assertEq(_share(id, 3, people[3]), 0);
    }

    function test_ifNobodyVotesThePrizeSplitsEqually() public {
        uint256 id = _create(_roster(4), 1200e6);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        for (uint256 i = 0; i < 4; i++) {
            assertEq(_share(id, i, people[i]), 300e6);
        }
    }

    // --- rules --------------------------------------------------------------

    function test_oneBallotPerSeatOnlyFromItsMember() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(50, 50));

        (externalEuint8[] memory h, bytes memory p) = _encrypt(_list(50, 50), people[0]);
        vm.prank(people[0]);
        vm.expectRevert(Backpat.AlreadyVoted.selector);
        app.castBallot(id, 0, h, p);

        vm.prank(people[0]);
        vm.expectRevert(Backpat.NotYourSeat.selector);
        app.castBallot(id, 1, h, p);

        vm.prank(people[5]);
        vm.expectRevert(Backpat.NotYourSeat.selector);
        app.castBallot(id, 2, h, p);

        vm.prank(people[1]);
        vm.expectRevert(Backpat.NoSuchSeat.selector);
        app.castBallot(id, 3, h, p);

        (externalEuint8[] memory one, bytes memory p1) = _encrypt(_list(100, 0, 0), people[1]);
        vm.prank(people[1]);
        vm.expectRevert(Backpat.WrongBallotLength.selector);
        app.castBallot(id, 1, one, p1);
    }

    function test_noVotesAfterDeadlineOrPayment() public {
        uint256 id = _create(_roster(3), 600e6);
        (externalEuint8[] memory h, bytes memory p) = _encrypt(_list(50, 50), people[0]);
        vm.warp(block.timestamp + 1 days);
        vm.prank(people[0]);
        vm.expectRevert(Backpat.VotingClosed.selector);
        app.castBallot(id, 0, h, p);

        app.paySplit(id);
        vm.prank(people[0]);
        vm.expectRevert(Backpat.AlreadyPaid.selector);
        app.castBallot(id, 0, h, p);
        vm.expectRevert(Backpat.AlreadyPaid.selector);
        app.paySplit(id);
    }

    function test_unknownSplit() public {
        vm.expectRevert(Backpat.NoSuchSplit.selector);
        app.paySplit(7);
        vm.expectRevert(Backpat.NoSuchSplit.selector);
        app.getSplit(0);
    }

    // --- open seat ----------------------------------------------------------

    function test_openSeatIsTakenByTheFirstVoterAndSealedBallotsWait() public {
        address[] memory roster = _roster(4);
        roster[3] = address(0);
        uint256 id = _create(roster, 1200e6);
        _vote(id, 0, people[0], _list(30, 30, 40));
        _vote(id, 1, people[1], _list(30, 30, 40));
        _vote(id, 2, people[2], _list(30, 30, 40));

        // A member of the team cannot take the open seat too.
        (externalEuint8[] memory h, bytes memory p) = _encrypt(_list(50, 30, 20), people[0]);
        vm.prank(people[0]);
        vm.expectRevert(Backpat.AlreadyInTeam.selector);
        app.castBallot(id, 3, h, p);

        address judge = people[5];
        _vote(id, 3, judge, _list(50, 30, 20));
        assertEq(app.getSplit(id).members[3], judge);
        app.paySplit(id);
        assertEq(_share(id, 3, judge), 360e6); // 120 of 400 points
    }

    function test_openSeatNobodyTakesGoesBackToTheFunder() public {
        address[] memory roster = _roster(3);
        roster[2] = address(0);
        uint256 id = _create(roster, 600e6);
        uint256 before = _balanceOrZero(funder);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        assertEq(_balance(funder) - before, 200e6);
        assertEq(_share(id, 2, funder), 200e6);
    }

    function _balanceOrZero(address who) internal returns (uint256) {
        (, uint64 value) = tryPlaintextOf(cusdc.confidentialBalanceOf(who));
        return value;
    }

    // --- confidentiality ----------------------------------------------------

    function decryptBallotExternally(euint16 handle, uint256 key) external returns (uint16) {
        return decrypt(handle, address(app), key);
    }

    function decryptShareExternally(euint64 handle, uint256 key) external returns (uint64) {
        return decrypt(handle, address(app), key);
    }

    function decryptValidityExternally(ebool handle, uint256 key) external returns (bool) {
        return decrypt(handle, address(app), key);
    }

    function test_nobodyCanReadABallot() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(70, 30));
        euint16 sealedEntry = app.ballotHandle(id, 0, 1);

        address[4] memory readers = [people[0], people[1], people[2], funder];
        for (uint256 i = 0; i < 4; i++) {
            uint256 key = keys[readers[i]];
            vm.expectRevert();
            this.decryptBallotExternally(sealedEntry, key);
        }
        assertEq(euint64.unwrap(app.shareHandle(id, 0)), bytes32(0), "no share exists before payment");

        ebool valid = app.validityHandle(id, 0);
        vm.expectRevert();
        this.decryptValidityExternally(valid, keys[people[1]]);
    }

    function test_afterPaymentEachMemberReadsOnlyTheirOwnShare() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(70, 30));
        _vote(id, 1, people[1], _list(60, 40));
        _vote(id, 2, people[2], _list(50, 50));
        app.paySplit(id);

        for (uint256 seat = 0; seat < 3; seat++) {
            euint64 share = app.shareHandle(id, seat);
            for (uint256 reader = 0; reader < 3; reader++) {
                if (reader == seat) {
                    this.decryptShareExternally(share, keys[people[reader]]);
                } else {
                    vm.expectRevert();
                    this.decryptShareExternally(share, keys[people[reader]]);
                }
            }
        }
        // Still sealed after payment.
        euint16 sealedEntry = app.ballotHandle(id, 0, 1);
        vm.expectRevert();
        this.decryptBallotExternally(sealedEntry, keys[people[0]]);
    }

    /// @dev Asks the permission contract directly, so no other failure can pass for a refusal.
    function test_noOneHoldsPermissionOnABallotAndOnlyTheRecipientOnAShare() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(70, 30));
        _vote(id, 1, people[1], _list(60, 40));
        _vote(id, 2, people[2], _list(50, 50));

        address[6] memory outsiders = [people[0], people[1], people[2], funder, address(cusdc), people[5]];
        IAclView acl = IAclView(ZamaConfig.getBscCoprocessorConfig().ACLAddress);
        for (uint256 from = 0; from < 3; from++) {
            for (uint256 to = 0; to < 3; to++) {
                if (from == to) continue;
                bytes32 sealedEntry = euint16.unwrap(app.ballotHandle(id, from, to));
                assertTrue(acl.persistAllowed(sealedEntry, address(app)), "the contract can compute on it");
                for (uint256 i = 0; i < outsiders.length; i++) {
                    assertFalse(acl.persistAllowed(sealedEntry, outsiders[i]));
                }
            }
        }

        app.paySplit(id);
        for (uint256 seat = 0; seat < 3; seat++) {
            bytes32 share = euint64.unwrap(app.shareHandle(id, seat));
            for (uint256 reader = 0; reader < 3; reader++) {
                assertEq(acl.persistAllowed(share, people[reader]), reader == seat);
            }
            assertFalse(acl.persistAllowed(share, funder));
            assertFalse(acl.persistAllowed(share, people[5]));
        }
        // Payment grants nothing on the ballots.
        bytes32 entry = euint16.unwrap(app.ballotHandle(id, 0, 1));
        for (uint256 i = 0; i < outsiders.length; i++) {
            assertFalse(acl.persistAllowed(entry, outsiders[i]));
        }
    }

    // --- a recipient the token refuses ---------------------------------------

    function test_oneRefusedRecipientDoesNotLockTheOthers() public {
        uint256 id = _create(_roster(3), 600e6);
        cusdc.setRefused(people[1]);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);

        assertEq(_balance(people[0]), 200e6);
        assertEq(_balance(people[2]), 200e6);
        assertTrue(app.isUnpaid(id, 1));
        assertEq(_balance(address(app)), 200e6);

        vm.expectRevert();
        app.retryPayment(id, 1);
        assertTrue(app.isUnpaid(id, 1), "still owed after a failed retry");

        cusdc.setRefused(address(0));
        app.retryPayment(id, 1);
        assertEq(_balance(people[1]), 200e6);
        assertEq(_balance(address(app)), 0);
        vm.expectRevert(Backpat.NothingToRetry.selector);
        app.retryPayment(id, 1);
    }

    function test_splitsCannotSpendEachOthersPrize() public {
        uint256 first = _create(_roster(3), 600e6);
        uint256 second = _create(_roster(4), 1200e6);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(first);
        assertEq(_balance(address(app)), app.getSplit(second).prize);
        app.paySplit(second);
        assertEq(_balance(address(app)), 0);
    }
}
