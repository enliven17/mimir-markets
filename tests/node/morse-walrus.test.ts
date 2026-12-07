import assert from "node:assert/strict";
import test from "node:test";

import {
  MORSE_VERDICT_SCHEMA,
  buildMorseVerdictPayload,
  morseEnvConfig,
  suiscanUrl,
  verifyMorseVerdictPayload,
  walrusAggregatorBlobUrl,
} from "../../lib/morse/walrus";
import { sealBundle, type VerdictBundle } from "../../lib/verdict-bundle";

function sampleBundle(): VerdictBundle {
  return {
    version: 2,
    program: "0x4a846757db42d258ea30b29a53dac025207846fd",
    claimId: 42,
    decidedAt: 1796650000000,
    claim: {
      question: "Will BTC close above $100,000?",
      creatorPosition: "Yes",
      counterPosition: "No",
      resolutionUrl: "https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT",
      category: "crypto",
      deadline: 1796649000,
    },
    evidence: {
      fetcher: "direct",
      text: '{"symbol":"BTCUSDT","price":"102500.00"}',
      fetchedAt: 1796649100000,
      sha256: "abc123",
    },
    resolver: { spec: null, detail: "price-cross-check" },
    rawVerdict: { verdict: "SIDE_A", confidence: 98, explanation: "Price above threshold." },
    adjustments: [],
    finalVerdict: { verdict: "SIDE_A", confidence: 98, explanation: "Price above threshold." },
  };
}

test("morse payload seals and verifies Proof-of-Reasoning Merkle root", () => {
  const bundle = sampleBundle();
  const sealed = sealBundle(bundle);
  const evidenceHash = "0x" + sealed.hash;

  const payload = buildMorseVerdictPayload({
    arcNetwork: "testnet",
    chainId: 5042002,
    contract: "0x4a846757db42d258ea30b29a53dac025207846fd",
    kind: "pool",
    marketId: 42,
    txHash: "0x" + "ab".repeat(32),
    evidenceHash,
    explorerTxUrl: "https://testnet.arcscan.app/tx/0x" + "ab".repeat(32),
    side: 1,
    confidence: 98,
    summary: "BTC closed above $100,000.",
    bundle,
    archivedAt: 1796650100000,
  });

  assert.equal(payload.schema, MORSE_VERDICT_SCHEMA);
  assert.equal(payload.proofOfReasoning.root, evidenceHash.toLowerCase());

  const ok = verifyMorseVerdictPayload(payload, evidenceHash);
  assert.equal(ok.valid, true);
  assert.equal(ok.recomputedRoot, evidenceHash.toLowerCase());

  // Tampering with any reasoning field breaks verification
  const tampered = structuredClone(payload);
  tampered.proofOfReasoning.bundle.finalVerdict.verdict = "SIDE_B";
  const bad = verifyMorseVerdictPayload(tampered, evidenceHash);
  assert.equal(bad.valid, false);
  assert.match(bad.reason ?? "", /does not match/);

  // Wrong on-chain Arc evidenceHash is rejected
  const wrongChainHash = verifyMorseVerdictPayload(payload, "0x" + "ff".repeat(32));
  assert.equal(wrongChainHash.valid, false);
});

test("morse env parsing and explorer URLs", () => {
  const cfg = morseEnvConfig({
    MORSE_NETWORK: "testnet",
    MORSE_PUBLICATION_ID: "0x1234",
    MORSE_PUBLISHER_CAP_ID: "0x5678",
    MORSE_EPOCHS: "5",
  });
  assert.equal(cfg.network, "testnet");
  assert.equal(cfg.publicationId, "0x1234");
  assert.equal(cfg.collectionName, "verdicts");
  assert.equal(cfg.epochs, 5);
  assert.equal(suiscanUrl("testnet", "object", "0x1234"), "https://suiscan.xyz/testnet/object/0x1234");
  assert.equal(
    walrusAggregatorBlobUrl("testnet", "abc_123"),
    "https://aggregator.walrus-testnet.walrus.space/v1/blobs/abc_123",
  );
});
