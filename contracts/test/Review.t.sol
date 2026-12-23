// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8, euint16, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig, ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Backpat} from "../src/Backpat.sol";
import {Base} from "./Base.sol";
import {IAclView} from "./Backpat.t.sol";

/// @dev Makes an encrypted number that the voter, a second reader and the app may all use.
contract ReceiptMaker is ZamaBscConfig {
    function make(uint8 value, address voter, address buyer, address app) external returns (euint8 handle) {
        handle = FHE.asEuint8(value);
        FHE.allowThis(handle);
        FHE.allow(handle, voter);
        FHE.allow(handle, buyer);
        FHE.allow(handle, app);
    }
}

/// @dev One test per point of the self review. Each finding failed here before it was fixed.
contract ReviewTest is Base {
    // --- finding 1: with fewer than three ballots a payout is somebody's ballot ------------

    function test_twoBallotsInATeamOfThreeDoNotRevealEachOther() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(50, 50));
        _vote(id, 1, people[1], _list(90, 10)); // ben gives ana 90
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        // Before the fix ana read 280e6 here, which is ben's 90 points and nothing else.
        for (uint256 i = 0; i < 3; i++) {
            assertEq(_share(id, i, people[i]), 200e6, "too few ballots to hide one, so equal");
        }
    }

    function test_oneBallotInATeamOfFiveIsNotReadableFromPayouts() public {
        uint256 id = _create(_roster(5), 1000e6);
        uint8[] memory entries = new uint8[](4);
        (entries[0], entries[1]) = (99, 1);
        _vote(id, 0, people[0], entries);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        for (uint256 i = 0; i < 5; i++) {
            assertEq(_share(id, i, people[i]), 200e6);
        }
    }

    function test_threeBallotsInATeamOfFourCount() public {
        uint256 id = _create(_roster(4), 1200e6);
        _vote(id, 0, people[0], _list(100, 0, 0));
        _vote(id, 1, people[1], _list(100, 0, 0));
        _vote(id, 2, people[2], _list(100, 0, 0));
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        // Units of 1200: ana 300 + 300 + 100, ben 300 + 100, cleo 100, dev 0.
        assertEq(_share(id, 0, people[0]), 700e6);
        assertEq(_share(id, 1, people[1]), 400e6);
        assertEq(_share(id, 2, people[2]), 100e6);
        assertEq(_share(id, 3, people[3]), 0);
    }

    // --- finding 2: ERC 7984 can move nothing without a revert ------------------------------

    function test_aSilentZeroTransferIsStillOwed() public {
        uint256 id = _create(_roster(3), 600e6);
        vm.warp(block.timestamp + 1 days);
        cusdc.setSilent(people[1]);
        app.paySplit(id);
        assertEq(_balance(people[1]), 0, "nothing arrived");
        assertEq(_balance(address(app)), 200e6, "the share is still here");
        assertFalse(app.isUnpaid(id, 1), "the token gave no sign");
        assertEq(decrypt(app.owedHandle(id, 1), address(app), keys[people[1]]), 200e6, "ben can see it");
        assertEq(decrypt(app.owedHandle(id, 0), address(app), keys[people[0]]), 0);

        // Only ben can tell, so only ben may ask again. A retry that moves nothing keeps the debt.
        vm.prank(people[0]);
        vm.expectRevert(Backpat.NothingToRetry.selector);
        app.retryPayment(id, 1);
        vm.prank(people[1]);
        app.retryPayment(id, 1);
        assertEq(decrypt(app.owedHandle(id, 1), address(app), keys[people[1]]), 200e6);

        cusdc.setSilent(address(0));
        vm.prank(people[1]);
        app.retryPayment(id, 1);
        // Asking once more is harmless.
        vm.prank(people[1]);
        app.retryPayment(id, 1);
        assertEq(_balance(people[1]), 200e6);
        assertEq(_balance(address(app)), 0);
    }

    // --- finding 3: an empty proof let a voter use a number someone else can read ------------

    function decryptEntryExternally(euint8 handle, address context, uint256 key) external returns (uint8) {
        return decrypt(handle, context, key);
    }

    function test_aBallotCannotBeBuiltAsAReceiptForABuyer() public {
        uint256 id = _create(_roster(3), 600e6);
        ReceiptMaker maker = new ReceiptMaker();
        address buyer = people[5];
        euint8 first = maker.make(100, people[0], buyer, address(app));
        euint8 second = maker.make(0, people[0], buyer, address(app));
        assertEq(this.decryptEntryExternally(first, address(maker), keys[buyer]), 100, "the buyer can read it");

        externalEuint8[] memory entries = new externalEuint8[](2);
        entries[0] = FHE.toExternal(first);
        entries[1] = FHE.toExternal(second);
        vm.prank(people[0]);
        vm.expectRevert(Backpat.ProofRequired.selector);
        app.castBallot(id, 0, entries, "");
    }

    // --- finding 4: a mistyped deadline locked the prize for good ----------------------------

    function test_aDeadlineInMillisecondsIsRefused() public {
        vm.warp(1_798_000_000);
        address[] memory roster = _roster(3);
        // One silent member would lock the prize for tens of thousands of years.
        vm.prank(funder);
        vm.expectRevert(Backpat.DeadlineTooFar.selector);
        app.createSplit(roster, PRIZE, uint64(block.timestamp * 1000));
    }

    // --- ideas that did not hold ---------------------------------------------------------------

    function test_aBallotCannotBeCopiedFromAnotherMember() public {
        uint256 id = _create(_roster(3), 600e6);
        (externalEuint8[] memory h, bytes memory p) = _encrypt(_list(80, 20), people[0]);
        vm.prank(people[0]);
        app.castBallot(id, 0, h, p);

        // The same ciphertexts and proof from another member.
        vm.prank(people[1]);
        (bool copied, bytes memory why) = address(app).call(abi.encodeCall(app.castBallot, (id, 1, h, p)));
        assertFalse(copied);
        // The proof is bound to the wallet that made it.
        assertEq(bytes4(why), bytes4(keccak256("InvalidSigner(address)")));

        // The sealed values themselves, with no proof.
        externalEuint8[] memory stored = new externalEuint8[](2);
        stored[0] = externalEuint8.wrap(euint16.unwrap(app.ballotHandle(id, 0, 1)));
        stored[1] = externalEuint8.wrap(euint16.unwrap(app.ballotHandle(id, 0, 2)));
        vm.prank(people[1]);
        vm.expectRevert(Backpat.ProofRequired.selector);
        app.castBallot(id, 1, stored, "");
        assertFalse(app.hasVoted(id, 1));
    }

    function test_reusingYourOwnBallotOnASecondTableAddsNoReader() public {
        uint256 one = _create(_roster(3), 600e6);
        uint256 two = _create(_roster(3), 600e6);
        (externalEuint8[] memory h, bytes memory p) = _encrypt(_list(80, 20), people[0]);
        vm.startPrank(people[0]);
        app.castBallot(one, 0, h, p);
        app.castBallot(two, 0, h, p);
        vm.stopPrank();
        IAclView acl = IAclView(ZamaConfig.getBscCoprocessorConfig().ACLAddress);
        for (uint256 i = 0; i < 4; i++) {
            address reader = i == 3 ? funder : people[i];
            assertFalse(acl.persistAllowed(euint16.unwrap(app.ballotHandle(one, 0, 1)), reader));
            assertFalse(acl.persistAllowed(euint16.unwrap(app.ballotHandle(two, 0, 1)), reader));
        }
    }

    function test_aTokenThatCallsBackCannotBePaidTwice() public {
        uint256 id = _create(_roster(3), 600e6);
        uint256 other = _create(_roster(3), 600e6);
        vm.warp(block.timestamp + 1 days);

        bytes[] memory calls = new bytes[](4);
        calls[0] = abi.encodeCall(app.paySplit, (id));
        calls[1] = abi.encodeCall(app.retryPayment, (id, 0));
        calls[2] = abi.encodeCall(app.retryPayment, (id, 1));
        calls[3] = abi.encodeCall(app.retryPayment, (id, 2));
        cusdc.setHook(address(app), calls);
        app.paySplit(id);

        assertEq(cusdc.hookRuns(), 12);
        assertEq(cusdc.hookSuccesses(), 0, "every call back is refused");
        for (uint256 i = 0; i < 3; i++) {
            assertEq(_balance(people[i]), 200e6);
        }
        assertEq(_balance(address(app)), app.getSplit(other).prize, "the other table is untouched");
    }

    function test_thePrizeCannotChangeAfterCreation() public {
        uint256 id = _create(_roster(3), 600e6);
        _vote(id, 0, people[0], _list(50, 50));
        uint256 prize = app.getSplit(id).prize;
        // Someone sends more of the token straight to the contract.
        usdc.mint(address(this), 50e6);
        usdc.approve(address(cusdc), 50e6);
        cusdc.wrap(address(app), 50e6);
        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);
        assertEq(app.getSplit(id).prize, prize);
        assertEq(_share(id, 0, people[0]) * 3, prize, "extra money changes no share");
    }
}
