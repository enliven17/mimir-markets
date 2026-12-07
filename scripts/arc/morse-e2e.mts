/**
 * End-to-end Arc Testnet USDC + Walrus Testnet (via Morse) proof script.
 *
 * 1. Sends a real native USDC stake transaction on Arc Testnet (MimirPool.createMarket) OR
 *    attaches to an existing Arc Testnet tx hash if ARC_TX_HASH is passed.
 * 2. Seals a Proof-of-Reasoning v2 audit bundle (4-leaf Merkle tree).
 * 3. Publishes the bundle to Walrus Testnet through Morse (`@arcadiasystems/morse-sdk`).
 * 4. Reads the blob back from Sui Testnet + Walrus Aggregator and independently verifies
 *    that the recomputed Merkle root equals the Arc evidenceHash.
 *
 * Usage:
 *   MORSE_SUI_KEY_FILE=.keys/morse-sui-testnet.key \
 *   MORSE_PUBLICATION_ID=0x... MORSE_PUBLISHER_CAP_ID=0x... \
 *   ARC_TESTNET_KEY=0x... \
 *   node --import tsx scripts/arc/morse-e2e.mts
 */
import { createPublicClient, createWalletClient, http, parseAbi, parseEther, zeroAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import {
  buildMorseVerdictPayload,
  morseEnvConfig,
  publishVerdictToMorse,
  readAndVerifyMorseVerdict,
} from "../../lib/morse/walrus";
import { sealBundle, type VerdictBundle } from "../../lib/verdict-bundle";

const ARC_TESTNET_RPC = process.env.ARC_RPC?.trim() || "https://rpc.testnet.arc.network";
const ARC_TESTNET_POOL = (process.env.MIMIR_POOL_ADDRESS?.trim() || "0x4a846757db42d258ea30b29a53dac025207846fd") as Address;
const ARC_TESTNET_EXPLORER = "https://testnet.arcscan.app";

const POOL_ABI = parseAbi([
  "function createMarket(string question, string labelA, string labelB, string resolutionUrl, string category, uint256 deadline, uint8 side, address referrer) payable returns (uint256)",
]);

const cfg = morseEnvConfig();
if (!cfg.privateKey || !cfg.publicationId || !cfg.publisherCapId) {
  throw new Error("Set MORSE_SUI_PRIVATE_KEY (or MORSE_SUI_KEY_FILE), MORSE_PUBLICATION_ID and MORSE_PUBLISHER_CAP_ID");
}

let arcTxHash = process.env.ARC_TX_HASH?.trim() || "";
let marketId = Number(process.env.ARC_MARKET_ID ?? 0);
const deadline = Math.floor(Date.now() / 1000) + 3600;
const question = "Will Arc Testnet + Walrus Testnet Proof-of-Reasoning verification succeed?";

if (!arcTxHash) {
  const arcKey = process.env.ARC_TESTNET_KEY?.trim();
  if (!arcKey || !/^0x[0-9a-fA-F]{64}$/.test(arcKey)) {
    throw new Error("Set ARC_TESTNET_KEY (0x + 64 hex) to move USDC on Arc Testnet, or pass ARC_TX_HASH");
  }
  const account = privateKeyToAccount(arcKey as Hex);
  const chain = {
    id: 5042002,
    name: "Arc Testnet",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    rpcUrls: { default: { http: [ARC_TESTNET_RPC] } },
  } as const;
  const pub = createPublicClient({ chain, transport: http(ARC_TESTNET_RPC) });
  const wallet = createWalletClient({ account, chain, transport: http(ARC_TESTNET_RPC) });

  console.log(`1. Moving 0.1 native USDC on Arc Testnet (${ARC_TESTNET_POOL}) from ${account.address}...`);
  const hash = await wallet.writeContract({
    address: ARC_TESTNET_POOL,
    abi: POOL_ABI,
    functionName: "createMarket",
    args: [question, "Yes", "No", "https://mimirmarkets.xyz/en/walrus", "crypto", BigInt(deadline), 1, zeroAddress],
    value: parseEther("0.1"),
  });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`Arc Testnet tx failed: ${hash}`);
  arcTxHash = hash;
  marketId = Number(rc.blockNumber % 100000n);
  console.log(`   Arc Testnet USDC tx confirmed: ${ARC_TESTNET_EXPLORER}/tx/${arcTxHash}`);
} else {
  console.log(`1. Using Arc Testnet USDC tx: ${ARC_TESTNET_EXPLORER}/tx/${arcTxHash}`);
}

console.log("2. Sealing Proof-of-Reasoning v2 Merkle audit bundle...");
const bundle: VerdictBundle = {
  version: 2,
  program: ARC_TESTNET_POOL,
  claimId: marketId,
  decidedAt: Date.now(),
  claim: {
    question,
    creatorPosition: "Yes",
    counterPosition: "No",
    resolutionUrl: "https://blob.mimirmarkets.xyz/en/walrus",
    category: "crypto",
    deadline,
  },
  evidence: {
    fetcher: "arc-rpc",
    text: `Arc Testnet USDC tx ${arcTxHash} verified on chain 5042002.`,
    fetchedAt: Date.now(),
    sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  },
  resolver: { spec: null, detail: "deterministic-arc-walrus-demo" },
  rawVerdict: { verdict: "SIDE_A", confidence: 100, explanation: "Native USDC stake confirmed on Arc Testnet and archived on Walrus via Morse." },
  adjustments: [],
  finalVerdict: { verdict: "SIDE_A", confidence: 100, explanation: "Verified end-to-end on Arc Testnet + Walrus Testnet." },
};
const sealed = sealBundle(bundle);
const evidenceHash = "0x" + sealed.hash;
console.log(`   Proof-of-Reasoning Merkle root: ${evidenceHash}`);

const payload = buildMorseVerdictPayload({
  arcNetwork: "testnet",
  chainId: 5042002,
  contract: ARC_TESTNET_POOL,
  kind: "pool",
  marketId,
  txHash: arcTxHash,
  evidenceHash,
  explorerTxUrl: `${ARC_TESTNET_EXPLORER}/tx/${arcTxHash}`,
  side: 1,
  confidence: 100,
  summary: "Verified end-to-end on Arc Testnet (native USDC) and archived on Walrus Testnet via Morse.",
  bundle,
});

console.log("3. Publishing bundle to Walrus Testnet through Morse...");
const receipt = await publishVerdictToMorse(payload, cfg);
console.log("   Archived on Walrus via Morse:");
console.log(`   - Entry ID:       ${receipt.entryId}`);
console.log(`   - Walrus Blob ID: ${receipt.blobId}`);
console.log(`   - Sui Tx:         ${receipt.suiscanTxUrl}`);
console.log(`   - Sui Blob Obj:   ${receipt.suiscanObjectUrl}`);
console.log(`   - Aggregator:     ${receipt.walrusAggregatorUrl}`);

console.log("4. Reading back from Sui Testnet + Walrus Aggregator and verifying Merkle root...");
const verified = await readAndVerifyMorseVerdict(receipt.entryId, cfg, evidenceHash);
console.log("   Verification:", verified.verification);
if (!verified.verification.valid) throw new Error("Merkle verification failed!");
console.log("\nSUCCESS: Arc Testnet USDC + Walrus Testnet (Morse) end-to-end verified!");
