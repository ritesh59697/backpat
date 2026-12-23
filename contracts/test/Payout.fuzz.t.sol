// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Base} from "./Base.sol";

/// @dev Compares the contract against a plain model for random teams, ballots and prizes.
contract PayoutFuzzTest is Base {
    function testFuzz_sharesMatchThePlainModelAndAddUpToThePrize(
        uint256 seed,
        uint8 sizeSeed,
        uint8 votedMask,
        uint8 invalidMask,
        uint64 amount
    ) public {
        uint256 n = bound(sizeSeed, minMembers, maxMembers);
        uint256 total = uint256(points) * (n - 1) * n;
        uint256 asked = bound(amount, total, 1_000_000e6);
        uint256 id = _create(_roster(n), asked);
        uint256 prize = app.getSplit(id).prize;
        assertLe(prize, asked);
        assertGt(prize + total, asked, "rounds down by less than D");

        uint256[] memory units = new uint256[](n);
        uint256 votes_;
        for (uint256 from = 0; from < n; from++) {
            votes_ += (votedMask >> from) & 1;
        }
        bool counted = votes_ >= app.MIN_BALLOTS();
        for (uint256 from = 0; from < n; from++) {
            bool votes = (votedMask >> from) & 1 == 1;
            bool broken = (invalidMask >> from) & 1 == 1;
            uint8[] memory entries = _random(n - 1, uint256(keccak256(abi.encode(seed, from))), broken);
            uint256 sum;
            for (uint256 k = 0; k < n - 1; k++) {
                sum += entries[k];
            }
            uint256 k2;
            for (uint256 to = 0; to < n; to++) {
                if (to == from) continue;
                // A ballot that does not add up becomes the most even one in whole points.
                uint256 even = points / (n - 1) + ((to + n - from - 1) % n < points % (n - 1) ? 1 : 0);
                units[to] += counted && votes ? (sum == points ? entries[k2] : even) * (n - 1) : points;
                k2++;
            }
            if (votes) _vote(id, from, people[from], entries);
        }

        vm.warp(block.timestamp + 1 days);
        app.paySplit(id);

        uint256 paid;
        for (uint256 seat = 0; seat < n; seat++) {
            uint256 share = _share(id, seat, people[seat]);
            assertEq(share, units[seat] * prize / total);
            paid += share;
        }
        assertEq(paid, prize, "payouts add up to the prize exactly");
        assertEq(_balance(address(app)), 0);
    }

    function _random(uint256 length, uint256 seed, bool broken) private view returns (uint8[] memory entries) {
        entries = new uint8[](length);
        uint256 left = points;
        for (uint256 k = 0; k + 1 < length; k++) {
            uint256 give = uint256(keccak256(abi.encode(seed, k))) % (left + 1);
            entries[k] = uint8(give);
            left -= give;
        }
        entries[length - 1] = uint8(left);
        if (broken) entries[0] = uint8(bound(seed, 0, type(uint8).max));
    }
}
