// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {externalEuint8, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {Backpat} from "../src/Backpat.sol";
import {MockUSDC, HostileConfidentialUSDC} from "../src/mocks/MockTokens.sol";

abstract contract Base is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

    MockUSDC internal usdc;
    HostileConfidentialUSDC internal cusdc;
    Backpat internal app;

    uint8 internal points;
    uint8 internal minMembers;
    uint8 internal maxMembers;
    uint64 internal maxVotingTime;

    address internal funder;
    address[] internal people;
    mapping(address => uint256) internal keys;

    uint256 internal constant PRIZE = 1000e6;

    function setUp() public virtual override {
        string memory cfg = vm.readFile("config/split.json");
        points = uint8(vm.parseJsonUint(cfg, ".points"));
        minMembers = uint8(vm.parseJsonUint(cfg, ".minMembers"));
        maxMembers = uint8(vm.parseJsonUint(cfg, ".maxMembers"));
        maxVotingTime = uint64(vm.parseJsonUint(cfg, ".maxVotingDays") * 1 days);

        usdc = new MockUSDC();
        cusdc = new HostileConfidentialUSDC(usdc);
        app = new Backpat(cusdc, points, minMembers, maxMembers, maxVotingTime);

        (address payer, uint256 payerKey) = makeAddrAndKey("funder");
        funder = payer;
        keys[payer] = payerKey;
        string[6] memory labels = ["ana", "ben", "cleo", "dev", "eli", "mallory"];
        for (uint256 i = 0; i < labels.length; i++) {
            (address who, uint256 key) = makeAddrAndKey(labels[i]);
            people.push(who);
            keys[who] = key;
        }
        usdc.mint(funder, 1_000_000e6);
        vm.prank(funder);
        usdc.approve(address(app), type(uint256).max);
        // A forge test is one transaction, so the per transaction caps would add up across calls.
        // HCU.t.sol checks the real limits one call at a time.
        disableHCULimits();
    }

    function _roster(uint256 n) internal view returns (address[] memory r) {
        r = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            r[i] = people[i];
        }
    }

    function _create(address[] memory roster, uint256 amount) internal returns (uint256 id) {
        vm.prank(funder);
        id = app.createSplit(roster, amount, uint64(block.timestamp + 1 days));
    }

    function _encrypt(uint8[] memory entries, address voter)
        internal
        returns (externalEuint8[] memory handles, bytes memory proof)
    {
        TypedValue[] memory values = new TypedValue[](entries.length);
        for (uint256 i = 0; i < entries.length; i++) {
            values[i] = tvUint8(entries[i]);
        }
        EncryptedInput memory input = encryptValues(values, address(app), voter);
        handles = new externalEuint8[](entries.length);
        for (uint256 i = 0; i < entries.length; i++) {
            handles[i] = input.externalEuint8At(i);
        }
        proof = input._ip;
    }

    function _vote(uint256 id, uint256 seat, address voter, uint8[] memory entries) internal {
        (externalEuint8[] memory handles, bytes memory proof) = _encrypt(entries, voter);
        vm.prank(voter);
        app.castBallot(id, seat, handles, proof);
    }

    function _list(uint8 a, uint8 b) internal pure returns (uint8[] memory r) {
        r = new uint8[](2);
        (r[0], r[1]) = (a, b);
    }

    function _list(uint8 a, uint8 b, uint8 c) internal pure returns (uint8[] memory r) {
        r = new uint8[](3);
        (r[0], r[1], r[2]) = (a, b, c);
    }

    function _share(uint256 id, uint256 seat, address who) internal returns (uint256) {
        return decrypt(app.shareHandle(id, seat), address(app), keys[who]);
    }

    function _balance(address who) internal returns (uint256) {
        euint64 handle = cusdc.confidentialBalanceOf(who);
        return plaintextOf(handle);
    }
}
