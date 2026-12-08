# Olympix Pre-Audit Security Review — Mimir

## 1. Summary

- **Project name:** Mimir (`mimir-markets`)
- **Date:** 2026-12-08
- **Review level:** Max (Critical, High, Medium, Low, Informational + Slither 0.11.6 static analysis + Foundry unit/invariant test suite)
- **Solidity compiler version:** `0.8.28` (`via_ir = true`, `optimizer = true`, `optimizer_runs = 1`, Foundry `forge 1.7.1`)

### Reviewed Files and SHA-256 Hashes

| File | SHA-256 Before Review | SHA-256 After Fixes |
|---|---|---|
| `contracts/MimirAgentPay.sol` | `1ca9dd79419f813d129905f7219e240d2ed165e23d1efd0ce830727a1c7c39ee` | `1ca9dd79419f813d129905f7219e240d2ed165e23d1efd0ce830727a1c7c39ee` |
| `contracts/MimirBscFees.sol` | `a1d7b8f46467f9786597bfda8b65321d7da0032fb0a3e3e023776c37ddc8a93c` | `a1d7b8f46467f9786597bfda8b65321d7da0032fb0a3e3e023776c37ddc8a93c` |
| `contracts/MimirFees.sol` | `998a69eaa2936918b48237c979848162b6fc6e47e23da48fcab0a5f541a720d5` | `6185c382898b297d92223bf52d67c9d60e34298b1f797bcedd45f839e465ffcb` |
| `contracts/MimirPool.sol` | `a5ead827bd45ea742b1e8e7aa74ac410dda9c8dce404cf96c4a20248724a16d8` | `1a6ee62d13223c4b3f81013b751fc7b04ef11db9bd2cfba20f0557956ed12e15` |
| `contracts/MimirPoolErc20.sol` | `611b1fb2bdcd3b2eefce67b1cc2e2e872109f64746c7536c77ae3f82b3822384` | `a4939f13e4c459b0ca6453624c0f211d704350fe36f7307eba6c5b1eb370f9cd` |
| `contracts/MimirV3.sol` | `5c45dcbad0839d13202ce0d0722678986c52ed46306f4fb3950febe08613a00f` | `6f903e52219394aee8c7861e770227962dc1d9df26ffd4c452e526297c3ac24e` |
| `contracts/MimirV3Erc20.sol` | `ca67820d50680a74d216700f3a8b76ed810bf66c4640adf140f6a8c05825b6b7` | `6e2d68c9b13beca5182ebb217f330c31321227bd62837d15b587f39813aafa6a` |
| `contracts/StakeHistory.sol` | `427e7a80399d1f05d2450dc7c0cf3459a6e9a25b139cec27320c273dfadf4175` | `427e7a80399d1f05d2450dc7c0cf3459a6e9a25b139cec27320c273dfadf4175` |

### Behavior Changes Made by Fixes

- **Role-separation enforcement (`F-01`):** `queueFeeRecipient`, `executeFeeRecipient`, `acceptOwnership`, and `executeOracle` in `MimirPool`, `MimirPoolErc20`, `MimirV3`, and `MimirV3Erc20` now revert with `RoleCollision()` if a transition would make `oracle` equal to `owner`, `arbiter`, `feeRecipient`, or `auditAgent` (preserving the constructor invariant across post-deploy rotations).
- **Emergency revocation clears pending queues (`F-02`, `F-03`):** `revokeOracle()` in all four market contracts and `revokeSigner()` in `MimirFees` now clear any queued `pendingOracle` / `pendingSigner` and its ETA so a permissionless `executeOracle()` / `executeSigner()` call cannot reinstate a queued key after an emergency revocation.
- **Explicit zero-initialization (`F-06`):** `uint256 b = 0;` in `MimirV3.eligibleTotals()` and `MimirV3Erc20.eligibleTotals()` (no runtime behavior change; resolves Slither `uninitialized-local`).
- **Storage write optimization (`MimirV3Erc20`):** `_createClaim` writes directly to `Claim storage c = claims[id]` instead of building a temporary 25-field memory struct, keeping runtime bytecode at `23,952` bytes (624 bytes under EIP-170) with identical state transitions.

---

## 2. Findings

| ID | Severity | Source | Title | File & Line | Status | Fix / Reason Open |
|---|---|---|---|---|---|---|
| F-01 | High | Review | Post-deploy role transitions (`executeOracle`, `acceptOwnership`, `queueFeeRecipient`, `executeFeeRecipient`) can violate `oracle` separation of duties | `contracts/MimirPool.sol:306,375,385,399`; `contracts/MimirPoolErc20.sol:367,451,461,475`; `contracts/MimirV3.sol:439,465,481,496`; `contracts/MimirV3Erc20.sol:519,545,561,576` | Fixed | Enforced `RoleCollision()` checks at queue and execute/accept time so `oracle` can never collide with `owner`, `arbiter`, `feeRecipient`, or `auditAgent`. |
| F-02 | Medium | Review | `revokeOracle()` leaves `pendingOracle` queued, allowing permissionless `executeOracle()` to reinstate an oracle after emergency revocation | `contracts/MimirPool.sol:325`; `contracts/MimirPoolErc20.sol:386`; `contracts/MimirV3.sol:398`; `contracts/MimirV3Erc20.sol:464` | Fixed | `revokeOracle()` now clears `pendingOracle` and `pendingOracleEta` atomically. |
| F-03 | Medium | Review | `MimirFees.revokeSigner()` leaves `pendingSigner` queued (and no `cancelSigner()` exists), allowing permissionless `executeSigner()` after emergency revocation | `contracts/MimirFees.sol:80-91` | Fixed | `revokeSigner()` now clears `pendingSigner` and `pendingSignerEta` atomically. |
| F-04 | Medium | Review | `MimirPool.setArbiter()` and `MimirV3.setArbiter()` take effect immediately without the 2-day timelock present in `MimirPoolErc20` and `MimirV3Erc20` | `contracts/MimirPool.sol:341`; `contracts/MimirV3.sol:416` | Open | Changing `setArbiter` to timelocked alters ABI/intended behavior and breaks parity with already-deployed Arc Mainnet contracts; requires owner decision. |
| F-05 | Low | Review | `MimirV3._createClaim` and `MimirV3Erc20._createClaim` allow deadlines shorter than `CHALLENGE_LOCK_SECONDS` (60s), creating unchallengeable claims | `contracts/MimirV3.sol:698`; `contracts/MimirV3Erc20.sol:808` | Open | Tightening deadline check changes behavior for short-lived claims; creator still pays entry fee and can `cancelClaim`, so left for product decision. |
| F-06 | Low | Slither | Uninitialized local variable `uint256 b;` in `eligibleTotals()` (`uninitialized-local`, reported Medium by Slither) | `contracts/MimirV3.sol:1025`; `contracts/MimirV3Erc20.sol:1159` | Fixed | Explicitly initialized `uint256 b = 0;` in both contracts; post-fix Slither reports 0 `uninitialized-local` findings. |
| F-07 | Low | Review | `MimirAgentPay._pay()` does not measure received balance delta (assumes non-fee-on-transfer ERC-20) | `contracts/MimirAgentPay.sol:77-89` | Accepted risk | Scoped exclusively to canonical Circle USDC on Base and Arc, which has no fee-on-transfer behavior. |
| F-08 | Informational | Slither | Strict equality `== 0` on timelock ETA sentinels and `history[n - 1].at == block.timestamp` (`incorrect-equality`, 10 instances post-fix) | `contracts/MimirFees.sol:95`; `contracts/MimirPool.sol:384,412`; `contracts/MimirPoolErc20.sol:415,452,477`; `contracts/MimirV3.sol:434,487`; `contracts/MimirV3Erc20.sol:452`; `contracts/StakeHistory.sol:11` | False positive | `eta == 0` is an explicit "nothing queued" sentinel (never compared to `block.timestamp`); `StakeHistory.record` intentionally coalesces same-block checkpoints. |
| F-09 | Informational | Slither | External `permit` / `transferFrom` calls before state updates or event emissions (`reentrancy-benign`, `reentrancy-events`, 5 instances) | `contracts/MimirPoolErc20.sol:508,547,661`; `contracts/MimirAgentPay.sol:64,77` | False positive | All `MimirPoolErc20` entrypoints are guarded by `nonReentrant`; `MimirAgentPay` sets `used[msg.sender][callId] = true` before `transferFrom` and holds zero funds. |
| F-10 | Informational | Slither | `block.timestamp` comparisons for deadlines, dispute windows, grace periods, and timelocks (`timestamp`, 75 instances) | All market contracts, `contracts/MimirFees.sol`, `contracts/StakeHistory.sol` | Accepted risk | Time windows span 60 seconds to 7 days; bounded validator timestamp drift (~1–15s) cannot materially manipulate market outcomes or timelocks. |
| F-11 | Informational | Slither | Inline assembly (`assembly`, 7), low-level call (`low-level-calls`, 1), cyclomatic complexity (`cyclomatic-complexity`, 3), naming conventions (`naming-convention`, 16), and `100000` gas literal (`too-many-digits`, 2) | `contracts/MimirPool.sol`, `contracts/MimirPoolErc20.sol`, `contracts/MimirV3.sol`, `contracts/MimirV3Erc20.sol`, `contracts/MimirAgentPay.sol` | Accepted risk | Inline assembly intentionally prevents return-data OOG bombs and bounds gas on pushes and Sentinel staticcalls; `MIN_STAKE` / `DISPUTE_BOND` naming matches deployed public ABI. |

---

## 3. Tests

- **Exact command run:** `forge test --summary`
- **Result:** **303 passed, 0 failed, 1 skipped** (`BaseMainnetForkTest` skipped without fork RPC) across 27 test suites, including all EIP-170 runtime size checks (`forge build --sizes --skip "contracts/test/**"` — all 8 contracts under 24,576 bytes).

### Test Files and Finding Coverage

| Test File | Suite(s) | Passed / Failed / Skipped | Finding IDs Covered |
|---|---|---|---|
| `contracts/test/OlympixReviewFixes.t.sol` | `OlympixReviewFixesTest` | 6 / 0 / 0 | `F-01` (`test_F01_poolCannotCollideOracleAcrossRoleTransitions`, `test_F01_v3CannotCollideOracleAcrossRoleTransitions`, `test_F01_erc20ContractsCannotCollideOracleAcrossRoleTransitions`), `F-02` (`test_F02_revokeOracleClearsQueuedOracleAcrossAllMarketContracts`), `F-03` (`test_F03_revokeSignerClearsQueuedSignerInMimirFees`), `F-06` (`test_F06_eligibleTotalsExplicitZeroInit`) |
| `contracts/test/AuditAgent.t.sol` | `AuditAgentTest` | 13 / 0 / 0 | `F-01`, EIP-170 runtime size check |
| `contracts/test/BscErc20.t.sol` | `BscErc20Test` | 9 / 0 / 0 | `F-04` (verifies timelocked arbiter on ERC-20 contracts), `F-11` (`_isSentinel` gas cap) |
| `contracts/test/LateDeposits.t.sol` | `LateDepositsTest` | 23 / 0 / 0 | `F-06`, `F-08` (`StakeHistory` coalescing), EIP-170 runtime size check |
| `contracts/test/MainnetHardening.t.sol` | `MimirFeesHardeningTest`, `MimirPoolHardeningTest`, `MimirV3HardeningTest` | 25 / 0 / 0 | `F-01`, `F-02`, `F-03` |
| `contracts/test/MimirAgentPay.t.sol` | `MimirAgentPayTest` | 10 / 0 / 0 | `F-07`, `F-09` |
| `contracts/test/MimirFees.t.sol` | `MimirFeesTest` | 12 / 0 / 0 | `F-03`, `F-08` |
| `contracts/test/MimirMinStake.t.sol` | `MimirMinStakeTest` | 5 / 0 / 0 | Core stake floor/bond invariants |
| `contracts/test/MimirPool.t.sol` | `MimirPoolTest` | 31 / 0 / 0 | Core native pool lifecycle & fees |
| `contracts/test/MimirPoolErc20.t.sol` | `MimirPoolErc20Test` | 28 / 0 / 0 | `F-09` (permit flows & reentrancy) |
| `contracts/test/MimirPoolInvariant.t.sol` | `MimirPoolInvariantTest` | 5 / 0 / 0 | Solvency & payout conservation invariants (64 runs × 200 calls) |
| `contracts/test/MimirV3.t.sol` | `MimirV3Test` | 22 / 0 / 0 | Core VS lifecycle |
| `contracts/test/MimirV3Dispute.t.sol` | `MimirV3DisputeTest` | 7 / 0 / 0 | Dispute window & bond settlement |
| `contracts/test/MimirV3Erc20.t.sol` | `MimirV3Erc20Test` | 41 / 0 / 0 | ERC-20 VS lifecycle & EIP-170 size limit |
| `contracts/test/MimirV3Invariant.t.sol` | `MimirV3InvariantTest` | 3 / 0 / 0 | VS solvency & conservation invariants |
| `contracts/test/MimirV3Review.t.sol` | `MimirV3ReviewTest` | 13 / 0 / 0 | Timelocks, grace periods, caps |
| `contracts/test/MimirV3Safety.t.sol` | `MimirV3SafetyTest` | 16 / 0 / 0 | `F-11` (gas-burning winner push fallback) |
| `contracts/test/MimirV3SmartAccount.t.sol` | `MimirV3SmartAccountTest` | 4 / 0 / 0 | Smart account pull/push payouts |
| `contracts/test/PausedRefund.t.sol` | `PausedRefundTest` | 5 / 0 / 0 | Paused refund escape hatch & EIP-170 |
| `contracts/test/PrivateClaim.t.sol` | `PrivateClaimTest` | 6 / 0 / 0 | Wallet-bound private invitations |
| `contracts/test/SecurityFixes.t.sol` | `FeesSecurityFixesTest`, `PoolSecurityFixesTest`, `SecurityFixesTest` | 18 / 0 / 0 | Copy fees, deadline bounds, entry fee cap |
| `contracts/test/StakeHistory.t.sol` | `StakeHistoryTest` | 1 / 0 / 0 | `F-08` (binary search & timestamp coalescing) |
| `contracts/test/BaseMainnetFork.t.sol` | `BaseMainnetForkTest` | 0 / 0 / 1 | Fork smoke test (skipped when `BASE_MAINNET_RPC` unset) |

---

## 4. Open items

1. **F-04 (Medium — Open): Instant `setArbiter()` on `MimirPool.sol` and `MimirV3.sol`**
   - **Plain-language risk:** On the native Arc contracts (`MimirPool` and `MimirV3`), the `owner` (a 2/3 Safe multisig in production) can replace the `arbiter` immediately without a 2-day timelock. If the owner multisig were compromised while a market is disputed, an attacker could swap the arbiter immediately and rule on active disputes before users notice. The newer ERC-20 ports (`MimirPoolErc20`, `MimirV3Erc20`) already enforce a 2-day timelock via `setArbiter` + `executeArbiter`.
   - **What you need to decide:** Whether to (a) upgrade `MimirPool.sol` and `MimirV3.sol` to the same 2-day timelocked `setArbiter` + `executeArbiter` pattern (which changes the ABI and requires redeploying Arc Mainnet contracts), or (b) accept the current behavior given that `owner` and `arbiter` are both the 2/3 Safe multisig on Arc Mainnet.

2. **F-05 (Low — Open): `MimirV3` / `MimirV3Erc20` allows claim deadlines less than 60s away**
   - **Plain-language risk:** A creator can open a VS claim whose deadline is 1–59 seconds in the future. Because `challengeClaim` closes 60 seconds before the deadline (`CHALLENGE_LOCK_SECONDS`), nobody can challenge it; the creator loses the 0.5% entry fee and must call `cancelClaim` to recover their net stake.
   - **What you need to decide:** Whether to enforce `a.deadline >= block.timestamp + CHALLENGE_LOCK_SECONDS` (matching `MimirPool`) or keep the current check so existing integrations/tests with short deadlines remain unaffected.

3. **F-07 (Low — Accepted risk): `MimirAgentPay` assumes standard non-fee-on-transfer USDC**
   - **Plain-language risk:** If deployed against a fee-on-transfer token, `Paid` would emit the gross amount rather than received amount. Safe as long as `MimirAgentPay` is only deployed with canonical Circle USDC.

4. **F-10 & F-11 (Informational — Accepted risk): `block.timestamp` comparisons, inline assembly, and naming conventions**
   - **Plain-language risk:** Standard Solidity patterns intentionally used to prevent return-data OOG bombs, cap external call gas, and preserve ABI compatibility. No action required unless Olympix requests stylistic cleanup.

---

## 5. Audit Provenance

| Field | Value |
|---|---|
| Reviewer / Tooling | Manual max-level security review + Slither `0.11.6` (102 detectors) + Foundry `forge 1.7.1` (`solc 0.8.28`, `via_ir = true`, `optimizer_runs = 1`) |
| Date | 2026-12-08 |
| Scope | `contracts/MimirAgentPay.sol`, `contracts/MimirBscFees.sol`, `contracts/MimirFees.sol`, `contracts/MimirPool.sol`, `contracts/MimirPoolErc20.sol`, `contracts/MimirV3.sol`, `contracts/MimirV3Erc20.sol`, `contracts/StakeHistory.sol` |
| Excluded from Scope | `contracts/test/**`, mocks, deploy scripts (`scripts/**`), dependencies (`node_modules/**`) |
| Pre-Fix Slither Command | `slither . --filter-paths "contracts/test\|node_modules\|lib" --exclude-dependencies` |
| Post-Fix Slither Command | `slither . --filter-paths "contracts/test\|node_modules\|lib" --exclude-dependencies` (0 High, 0 `uninitialized-local`) |
| Verification Test Command | `forge test --summary` (303 passed, 0 failed, 1 skipped) and `forge build --sizes --skip "contracts/test/**"` (all 8 contracts within EIP-170) |
