// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {MimirFees} from "../MimirFees.sol";
import {MimirPool, IMimirFees as IPoolFees} from "../MimirPool.sol";
import {MimirPoolErc20, IMimirFees as IPoolErc20Fees, IUsdc as IPoolUsdc} from "../MimirPoolErc20.sol";
import {MimirV3, IMimirFees as IV3Fees} from "../MimirV3.sol";
import {MimirV3Erc20, IMimirFees as IV3Erc20Fees, IUsdc as IV3Usdc} from "../MimirV3Erc20.sol";

interface VmOlympix {
    function warp(uint256) external;
    function deal(address, uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert(bytes4) external;
}

contract MockUsdc6 {
    function decimals() external pure returns (uint8) { return 6; }
    function balanceOf(address) external pure returns (uint256) { return 0; }
    function transfer(address, uint256) external pure returns (bool) { return true; }
    function transferFrom(address, address, uint256) external pure returns (bool) { return true; }
}

contract OlympixReviewFixesTest {
    VmOlympix constant vm = VmOlympix(address(uint160(uint256(keccak256("hevm cheat code")))));

    function assertEq(address a, address b) internal pure { require(a == b, "address mismatch"); }
    function assertEq(uint256 a, uint256 b) internal pure { require(a == b, "uint mismatch"); }
    function assertGt(uint256 a, uint256 b) internal pure { require(a > b, "expected gt"); }
    address owner = address(0x1001);
    address arbiter = address(0x1002);
    address oracle = address(0x1003);
    address feeTo = address(0x1004);
    address signer = address(0x1005);
    address candidate = address(0x1006);

    MimirFees fees;
    MockUsdc6 usdc;
    MimirPool pool;
    MimirV3 v3;
    MimirPoolErc20 poolErc20;
    MimirV3Erc20 v3Erc20;

    function setUp() public {
        vm.warp(1_700_000_000);
        fees = new MimirFees(owner, signer);
        usdc = new MockUsdc6();
        pool = new MimirPool(owner, arbiter, oracle, feeTo, IPoolFees(address(fees)), 1 days, 1e17);
        v3 = new MimirV3(owner, arbiter, oracle, feeTo, IV3Fees(address(fees)), 1 days, 1e17);
        poolErc20 = new MimirPoolErc20(owner, arbiter, oracle, feeTo, IPoolErc20Fees(address(fees)), 1 days, 1e5, IPoolUsdc(address(usdc)));
        v3Erc20 = new MimirV3Erc20(owner, arbiter, oracle, feeTo, IV3Erc20Fees(address(fees)), 1 days, 1e5, IV3Usdc(address(usdc)));
    }

    function test_F01_poolCannotCollideOracleAcrossRoleTransitions() public {
        // 1. queueFeeRecipient(oracle) must revert
        vm.prank(owner);
        vm.expectRevert(MimirPool.RoleCollision.selector);
        pool.queueFeeRecipient(oracle);

        // 2. executeOracle must revert if pendingOracle became arbiter in the meantime
        vm.prank(owner);
        pool.queueOracle(candidate);
        vm.prank(owner);
        pool.setArbiter(candidate);
        vm.warp(block.timestamp + pool.TIMELOCK_SECONDS());
        vm.expectRevert(MimirPool.RoleCollision.selector);
        pool.executeOracle();

        // 3. acceptOwnership must revert if pendingOwner is the current oracle
        vm.prank(owner);
        pool.transferOwnership(oracle);
        vm.warp(block.timestamp + pool.TIMELOCK_SECONDS());
        vm.prank(oracle);
        vm.expectRevert(MimirPool.RoleCollision.selector);
        pool.acceptOwnership();

        // 4. executeFeeRecipient must revert if pendingFeeRecipient became oracle in the meantime
        address other = address(0x1007);
        vm.prank(owner);
        pool.queueFeeRecipient(other);
        vm.prank(owner);
        pool.queueOracle(other);
        vm.warp(block.timestamp + pool.TIMELOCK_SECONDS());
        pool.executeOracle();
        vm.expectRevert(MimirPool.RoleCollision.selector);
        pool.executeFeeRecipient();
    }

    function test_F01_v3CannotCollideOracleAcrossRoleTransitions() public {
        vm.prank(owner);
        vm.expectRevert(MimirV3.RoleCollision.selector);
        v3.queueFeeRecipient(oracle);

        vm.prank(owner);
        v3.queueOracle(candidate);
        vm.prank(owner);
        v3.setArbiter(candidate);
        vm.warp(block.timestamp + v3.ORACLE_TIMELOCK_SECONDS());
        vm.expectRevert(MimirV3.RoleCollision.selector);
        v3.executeOracle();

        vm.prank(owner);
        v3.transferOwnership(oracle);
        vm.warp(block.timestamp + v3.OWNERSHIP_TIMELOCK_SECONDS());
        vm.prank(oracle);
        vm.expectRevert(MimirV3.RoleCollision.selector);
        v3.acceptOwnership();

        address other = address(0x1007);
        vm.prank(owner);
        v3.queueFeeRecipient(other);
        vm.prank(owner);
        v3.queueOracle(other);
        vm.warp(block.timestamp + v3.ORACLE_TIMELOCK_SECONDS());
        v3.executeOracle();
        vm.expectRevert(MimirV3.RoleCollision.selector);
        v3.executeFeeRecipient();
    }

    function test_F01_erc20ContractsCannotCollideOracleAcrossRoleTransitions() public {
        vm.prank(owner);
        vm.expectRevert(MimirPoolErc20.RoleCollision.selector);
        poolErc20.queueFeeRecipient(oracle);

        vm.prank(owner);
        poolErc20.transferOwnership(oracle);
        vm.warp(block.timestamp + poolErc20.TIMELOCK_SECONDS());
        vm.prank(oracle);
        vm.expectRevert(MimirPoolErc20.RoleCollision.selector);
        poolErc20.acceptOwnership();

        vm.prank(owner);
        vm.expectRevert(MimirV3Erc20.RoleCollision.selector);
        v3Erc20.queueFeeRecipient(oracle);

        vm.prank(owner);
        v3Erc20.transferOwnership(oracle);
        vm.warp(block.timestamp + v3Erc20.OWNERSHIP_TIMELOCK_SECONDS());
        vm.prank(oracle);
        vm.expectRevert(MimirV3Erc20.RoleCollision.selector);
        v3Erc20.acceptOwnership();
    }

    function test_F02_revokeOracleClearsQueuedOracleAcrossAllMarketContracts() public {
        vm.startPrank(owner);
        pool.queueOracle(candidate);
        v3.queueOracle(candidate);
        poolErc20.queueOracle(candidate);
        v3Erc20.queueOracle(candidate);

        pool.revokeOracle();
        v3.revokeOracle();
        poolErc20.revokeOracle();
        v3Erc20.revokeOracle();
        vm.stopPrank();

        vm.warp(block.timestamp + 3 days);

        vm.expectRevert(MimirPool.NothingQueued.selector);
        pool.executeOracle();
        vm.expectRevert(MimirV3.NothingQueued.selector);
        v3.executeOracle();
        vm.expectRevert(MimirPoolErc20.NothingQueued.selector);
        poolErc20.executeOracle();
        vm.expectRevert(MimirV3Erc20.NothingQueued.selector);
        v3Erc20.executeOracle();
    }

    function test_F03_revokeSignerClearsQueuedSignerInMimirFees() public {
        vm.prank(owner);
        fees.queueSigner(candidate);
        vm.prank(owner);
        fees.revokeSigner();

        assertEq(fees.signer(), address(0));
        assertEq(fees.pendingSigner(), address(0));
        assertEq(fees.pendingSignerEta(), 0);

        vm.warp(block.timestamp + fees.SIGNER_TIMELOCK_SECONDS());
        vm.expectRevert(MimirFees.NothingQueued.selector);
        fees.executeSigner();
    }

    function test_F06_eligibleTotalsExplicitZeroInit() public {
        address alice = address(0x2001);
        vm.deal(alice, 10 ether);
        vm.prank(alice);
        uint256 id = v3.createClaim{value: 1 ether}(
            "Will test pass?",
            "Yes",
            "No",
            "https://example.com",
            block.timestamp + 1 days,
            1 ether,
            "crypto",
            0,
            "binary",
            "pool",
            0,
            "",
            "",
            10,
            false,
            "",
            address(0)
        );
        (uint256 a, uint256 b) = v3.eligibleTotals(id);
        assertGt(a, 0);
        assertEq(b, 0);
    }
}
