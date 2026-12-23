// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title Backpat
/// @notice A team splits a prize by secret peer points. Each member divides a fixed number of
///         points among the other members. The prize pays out by the totals, in a confidential
///         token, and nobody can read who gave what.
/// @dev No owner, no admin, no upgrade path. Money that enters a split only leaves it as the
///      shares of that split.
///
///      Units: one ballot is always worth `points * (n - 1)` units. A valid ballot counts each
///      entry `p` as `p * (n - 1)`. A missing ballot counts `points` for every other seat. An
///      invalid one counts as the most even ballot that whole points allow. So all ballots
///      together are exactly `D = points * (n - 1) * n` units, whatever they say. The prize is a
///      multiple of `D`, so `share = seatUnits * (prize / D)` adds up to the prize with no
///      remainder and needs no encrypted division.
///
///      Who voted is public, and a missing ballot is a known constant. So a payout only hides a
///      ballot when at least two other ballots are mixed into it. That takes three ballots in
///      all. With fewer, no ballot is counted and the prize splits equally.
contract Backpat is ZamaBscConfig {
    using SafeERC20 for IERC20;

    /// @notice Ballots count only when at least this many are sealed. With two, each voter could
    ///         read the other's points out of their own payout. This is a fact of the math, not a
    ///         setting. It is also the smallest team.
    uint8 public constant MIN_BALLOTS = 3;

    struct Split {
        address funder;
        uint64 deadline;
        uint8 votes;
        bool paid;
        uint64 prize; // in confidential token units
        uint64 unit; // prize divided by D
        address[] members; // address(0) is an open seat
    }

    IERC7984ERC20Wrapper public immutable token;
    IERC20 public immutable underlying;
    uint8 public immutable points;
    uint8 public immutable minMembers;
    uint8 public immutable maxMembers;
    uint64 public immutable maxVotingTime; // seconds

    uint256 public splitCount;

    mapping(uint256 id => Split) private _splits;
    mapping(uint256 id => mapping(uint256 seat => bool)) private _voted;
    mapping(uint256 id => mapping(uint256 from => mapping(uint256 to => euint16))) private _units;
    mapping(uint256 id => mapping(uint256 seat => ebool)) private _valid;
    mapping(uint256 id => mapping(uint256 seat => euint64)) private _shares;
    mapping(uint256 id => mapping(uint256 seat => euint64)) private _owed;
    mapping(uint256 id => mapping(uint256 seat => bool)) private _unpaid;

    event SplitCreated(uint256 indexed id, address indexed funder, address[] members, uint64 prize, uint64 deadline);
    event SeatTaken(uint256 indexed id, uint256 seat, address indexed member);
    event BallotCast(uint256 indexed id, uint256 seat);
    event SplitPaid(uint256 indexed id, bool ballotsCounted);
    event PaymentFailed(uint256 indexed id, uint256 seat);
    event PaymentRetried(uint256 indexed id, uint256 seat);

    error BadConfig();
    error BadTeamSize();
    error DuplicateMember(address member);
    error DeadlineInPast();
    error DeadlineTooFar();
    error PrizeTooSmall();
    error PrizeTooLarge();
    error NoSuchSplit();
    error NoSuchSeat();
    error NotYourSeat();
    error AlreadyInTeam();
    error AlreadyVoted();
    error AlreadyPaid();
    error VotingClosed();
    error VotingOpen();
    error WrongBallotLength();
    error ProofRequired();
    error NothingToRetry();

    constructor(
        IERC7984ERC20Wrapper token_,
        uint8 points_,
        uint8 minMembers_,
        uint8 maxMembers_,
        uint64 maxVotingTime_
    ) {
        if (maxVotingTime_ == 0) revert BadConfig();
        if (points_ == 0 || minMembers_ < MIN_BALLOTS || maxMembers_ < minMembers_) revert BadConfig();
        // The most units one seat can reach is points * (n - 1) * (n - 1). It must fit in euint16.
        uint256 others = uint256(maxMembers_) - 1;
        if (uint256(points_) * others * others > type(uint16).max) revert BadConfig();

        token = token_;
        underlying = IERC20(token_.underlying());
        points = points_;
        minMembers = minMembers_;
        maxMembers = maxMembers_;
        maxVotingTime = maxVotingTime_;
    }

    // -------------------------------------------------------------------------
    // Create
    // -------------------------------------------------------------------------

    /// @notice Creates a split and pays its prize in the underlying token.
    /// @param members One address per seat. address(0) leaves a seat open for the first wallet
    ///        that votes from it.
    /// @param amount The most the funder wants to pay, in underlying units. It is rounded down
    ///        so that it splits exactly. Only the rounded amount is pulled.
    function createSplit(address[] calldata members, uint256 amount, uint64 deadline) external returns (uint256 id) {
        uint256 n = members.length;
        if (n < minMembers || n > maxMembers) revert BadTeamSize();
        if (deadline <= block.timestamp) revert DeadlineInPast();
        // The prize waits for the deadline when a member stays silent, so it must be reachable.
        if (deadline - block.timestamp > maxVotingTime) revert DeadlineTooFar();
        for (uint256 i = 0; i < n; i++) {
            if (members[i] == address(0)) continue;
            for (uint256 j = i + 1; j < n; j++) {
                if (members[i] == members[j]) revert DuplicateMember(members[i]);
            }
        }

        uint256 rate = token.rate();
        uint256 totalUnits = uint256(points) * (n - 1) * n;
        uint256 unit = amount / rate / totalUnits;
        if (unit == 0) revert PrizeTooSmall();
        if (unit > type(uint64).max / totalUnits) revert PrizeTooLarge();
        uint256 prize = unit * totalUnits;

        id = splitCount++;
        Split storage s = _splits[id];
        s.funder = msg.sender;
        s.deadline = deadline;
        s.prize = uint64(prize);
        s.unit = uint64(unit);
        s.members = members;
        emit SplitCreated(id, msg.sender, members, uint64(prize), deadline);

        uint256 pulled = prize * rate;
        underlying.safeTransferFrom(msg.sender, address(this), pulled);
        underlying.forceApprove(address(token), pulled);
        token.wrap(address(this), pulled);
    }

    // -------------------------------------------------------------------------
    // Vote
    // -------------------------------------------------------------------------

    /// @notice Casts the sealed ballot of one seat.
    /// @param entries Encrypted points for every other seat, in seat order, skipping your own.
    function castBallot(uint256 id, uint256 seat, externalEuint8[] calldata entries, bytes calldata inputProof)
        external
    {
        Split storage s = _split(id);
        uint256 n = s.members.length;
        if (s.paid) revert AlreadyPaid();
        if (block.timestamp >= s.deadline) revert VotingClosed();
        if (seat >= n) revert NoSuchSeat();
        if (_voted[id][seat]) revert AlreadyVoted();
        _claimSeat(id, s, seat);
        if (entries.length != n - 1) revert WrongBallotLength();
        // Without a proof the library accepts any stored value the caller may use, even one that
        // other people can read. That would let a voter hand a buyer a readable ballot.
        if (inputProof.length == 0) revert ProofRequired();

        euint16[] memory given = new euint16[](n - 1);
        euint16 sum;
        for (uint256 k = 0; k < n - 1; k++) {
            given[k] = FHE.asEuint16(FHE.fromExternal(entries[k], inputProof));
            sum = k == 0 ? given[0] : FHE.add(sum, given[k]);
        }

        // An invalid ballot must not be visible, so it is replaced on ciphertext, not reverted.
        ebool valid = FHE.eq(sum, uint16(points));
        // The replacement uses whole points, like any real ballot. Otherwise the remainder of a
        // share would show how many ballots were replaced. The points left over go to the next seats.
        uint256 even = points / (n - 1);
        uint256 extra = points % (n - 1);
        for (uint256 k = 0; k < n - 1; k++) {
            uint256 to = (seat + 1 + k) % n;
            uint256 entry = to < seat ? to : to - 1;
            euint16 replacement = FHE.asEuint16(uint16((even + (k < extra ? 1 : 0)) * (n - 1)));
            euint16 value = FHE.select(valid, FHE.mul(given[entry], uint16(n - 1)), replacement);
            _units[id][seat][to] = value;
            FHE.allowThis(value);
        }

        _valid[id][seat] = valid;
        FHE.allowThis(valid);
        FHE.allow(valid, msg.sender);

        _voted[id][seat] = true;
        s.votes++;
        emit BallotCast(id, seat);
    }

    // -------------------------------------------------------------------------
    // Pay
    // -------------------------------------------------------------------------

    /// @notice Adds the sealed ballots and pays every seat. Anyone may call it once all seats
    ///         have voted, or after the deadline.
    function paySplit(uint256 id) external {
        Split storage s = _split(id);
        if (s.paid) revert AlreadyPaid();
        uint256 n = s.members.length;
        if (s.votes < n && block.timestamp < s.deadline) revert VotingOpen();
        s.paid = true;
        bool counted = s.votes >= MIN_BALLOTS;
        emit SplitPaid(id, counted);

        uint64 unit = s.unit;
        for (uint256 seat = 0; seat < n; seat++) {
            euint64 share = FHE.mul(FHE.asEuint64(_total(id, seat, n, counted)), unit);
            _shares[id][seat] = share;
            address to = _recipient(s, seat);
            FHE.allowThis(share);
            FHE.allow(share, to);

            // One refused recipient must not lock everyone else's money.
            euint64 owed = share;
            FHE.allowTransient(share, address(token));
            try token.confidentialTransfer(to, share) returns (euint64 sent) {
                owed = FHE.sub(share, sent);
            } catch {
                _unpaid[id][seat] = true;
                emit PaymentFailed(id, seat);
            }
            _setOwed(id, seat, to, owed);
        }
    }

    /// @notice Sends what a seat is still owed. Anyone may call it after the token refused the
    ///         seat. The recipient may always call it, because a transfer can also move nothing
    ///         without failing, and only the recipient can see that.
    function retryPayment(uint256 id, uint256 seat) external {
        Split storage s = _split(id);
        euint64 owed = _owed[id][seat];
        if (!FHE.isInitialized(owed)) revert NothingToRetry();
        address to = _recipient(s, seat);
        if (!_unpaid[id][seat] && msg.sender != to) revert NothingToRetry();
        _owed[id][seat] = euint64.wrap(0);
        _unpaid[id][seat] = false;
        emit PaymentRetried(id, seat);

        FHE.allowTransient(owed, address(token));
        _setOwed(id, seat, to, FHE.sub(owed, token.confidentialTransfer(to, owed)));
    }

    // -------------------------------------------------------------------------
    // Views
    // -------------------------------------------------------------------------

    function getSplit(uint256 id) external view returns (Split memory) {
        return _split(id);
    }

    function hasVoted(uint256 id, uint256 seat) external view returns (bool) {
        return _voted[id][seat];
    }

    /// @notice The ciphertext handle of the points one seat gave another. Nobody can decrypt it.
    function ballotHandle(uint256 id, uint256 from, uint256 to) external view returns (euint16) {
        return _units[id][from][to];
    }

    /// @notice Whether the ballot of a seat added up. Only the voter can decrypt it.
    function validityHandle(uint256 id, uint256 seat) external view returns (ebool) {
        return _valid[id][seat];
    }

    /// @notice The share of a seat. Only its recipient can decrypt it.
    function shareHandle(uint256 id, uint256 seat) external view returns (euint64) {
        return _shares[id][seat];
    }

    /// @notice What a seat is still owed after payment. Zero when everything arrived. Only its
    ///         recipient can decrypt it.
    function owedHandle(uint256 id, uint256 seat) external view returns (euint64) {
        return _owed[id][seat];
    }

    /// @notice Whether the token refused this seat outright.
    function isUnpaid(uint256 id, uint256 seat) external view returns (bool) {
        return _unpaid[id][seat];
    }

    // -------------------------------------------------------------------------
    // Internal
    // -------------------------------------------------------------------------

    function _split(uint256 id) private view returns (Split storage) {
        if (id >= splitCount) revert NoSuchSplit();
        return _splits[id];
    }

    function _claimSeat(uint256 id, Split storage s, uint256 seat) private {
        address occupant = s.members[seat];
        if (occupant == msg.sender) return;
        if (occupant != address(0)) revert NotYourSeat();
        for (uint256 i = 0; i < s.members.length; i++) {
            if (s.members[i] == msg.sender) revert AlreadyInTeam();
        }
        s.members[seat] = msg.sender;
        emit SeatTaken(id, seat, msg.sender);
    }

    /// @dev The units of one seat. Encrypted ballots are added, missing ones count as equal.
    function _total(uint256 id, uint256 seat, uint256 n, bool counted) private returns (euint16 total) {
        uint256 missing = 0;
        for (uint256 from = 0; from < n; from++) {
            if (from != seat && !(counted && _voted[id][from])) missing++;
        }
        total = FHE.asEuint16(uint16(missing * points));
        for (uint256 from = 0; from < n; from++) {
            if (from != seat && counted && _voted[id][from]) total = FHE.add(total, _units[id][from][seat]);
        }
    }

    function _setOwed(uint256 id, uint256 seat, address to, euint64 owed) private {
        _owed[id][seat] = owed;
        FHE.allowThis(owed);
        FHE.allow(owed, to);
    }

    /// @dev The share of a seat nobody took goes back to the funder.
    function _recipient(Split storage s, uint256 seat) private view returns (address) {
        address member = s.members[seat];
        return member == address(0) ? s.funder : member;
    }
}
