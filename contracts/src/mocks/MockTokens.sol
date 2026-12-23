// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

// Local and test stand-ins for Zama's USDCMock and cUSDCMock. Never deployed to a public chain.
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {
    ERC7984ERC20Wrapper
} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin (Mock)", "USDCMock") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract MockConfidentialUSDC is ERC7984ERC20Wrapper, ZamaEthereumConfig {
    constructor(IERC20 underlying_)
        ERC7984("Confidential USDC (Mock)", "cUSDCMock", "")
        ERC7984ERC20Wrapper(underlying_)
    {}
}

/// @dev A token that misbehaves on request. Only the tests use it. It can refuse a recipient loudly,
///      move nothing without saying so (what ERC 7984 does when it cannot move an amount), or call
///      back into another contract in the middle of a transfer.
contract HostileConfidentialUSDC is MockConfidentialUSDC {
    address public refused;
    address public silent;
    address public hookTarget;
    bytes[] public hookCalls;
    uint256 public hookRuns;
    uint256 public hookSuccesses;

    constructor(IERC20 underlying_) MockConfidentialUSDC(underlying_) {}

    function setRefused(address who) external {
        refused = who;
    }

    function setSilent(address who) external {
        silent = who;
    }

    function setHook(address target, bytes[] calldata calls) external {
        hookTarget = target;
        hookCalls = calls;
    }

    function _update(address from, address to, euint64 amount) internal override returns (euint64) {
        require(to != refused || to == address(0), "refused");
        if (to == silent && to != address(0)) amount = FHE.asEuint64(0);
        euint64 moved = super._update(from, to, amount);
        if (hookTarget != address(0) && from == hookTarget) {
            for (uint256 i = 0; i < hookCalls.length; i++) {
                hookRuns++;
                (bool ok,) = hookTarget.call(hookCalls[i]);
                if (ok) hookSuccesses++;
            }
        }
        return moved;
    }
}
