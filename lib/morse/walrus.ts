/**
 * Morse (morsecms.xyz) × Walrus integration for Mimir Proof-of-Reasoning verdict archives.
 *
 * Every Arc oracle settlement commits a 32-byte Proof-of-Reasoning Merkle root (`evidenceHash`)
 * on-chain. This module publishes the full canonical audit bundle to Walrus decentralized storage
 * through the Morse dCMS protocol on Sui, and reads + independently verifies blobs back against
 * the on-chain root.
 */
import { existsSync, readFileSync } from "node:fs";
import type { BlobObjectId, PublicationId, PublisherCapId } from "@arcadiasystems/morse-sdk";

import { bundleHash, type VerdictBundle } from "../verdict-bundle";

export type MorseNetwork = "testnet" | "mainnet";

export const MORSE_VERDICT_SCHEMA = "mimir.arc-walrus-verdict.v1" as const;
export const DEFAULT_MORSE_COLLECTION = "verdicts";
export const DEFAULT_MORSE_EPOCHS = 3;

export interface MorseEnvConfig {
  network: MorseNetwork;
  privateKey: string | null;
  publicationId: string | null;
  publisherCapId: string | null;
  collectionName: string;
  epochs: number;
}

export interface MorseVerdictPayload {
  schema: typeof MORSE_VERDICT_SCHEMA;
  archivedAt: number;
  arc: {
    network: "testnet" | "mainnet";
    chainId: number;
    contract: string;
    kind: "vs" | "pool";
    marketId: number;
    txHash: string;
    evidenceHash: string;
    explorerTxUrl: string;
  };
  verdict: {
    side: number;
    confidence: number;
    summary: string;
  };
  proofOfReasoning: {
    version: number;
    root: string;
    bundle: VerdictBundle;
  };
}

export interface MorseArchiveReceipt {
  network: MorseNetwork;
  publicationId: string;
  collectionName: string;
  entryId: number;
  revisionId: number;
  digest: string;
  blobObjectId: string;
  blobId: string;
  evidenceHash: string;
  suiscanTxUrl: string;
  suiscanObjectUrl: string;
  suiscanPubUrl: string;
  walrusAggregatorUrl: string;
}

export interface VerifiedMorseVerdict {
  entryId: number;
  name: string;
  author: string;
  blobObjectId: string | null;
  suiscanObjectUrl: string | null;
  payload: MorseVerdictPayload | null;
  verification: {
    valid: boolean;
    recomputedRoot: string | null;
    expectedRoot: string | null;
    reason?: string;
  };
}

function readKeyFromEnv(e: Record<string, string | undefined>): string | null {
  const inline = e.MORSE_SUI_PRIVATE_KEY?.trim();
  if (inline) return inline;
  const keyFile = e.MORSE_SUI_KEY_FILE?.trim();
  if (keyFile && existsSync(keyFile)) {
    const k = readFileSync(keyFile, "utf8").trim();
    if (k) return k;
  }
  return null;
}

export function morseEnvConfig(e: Record<string, string | undefined> = process.env): MorseEnvConfig {
  const network: MorseNetwork = e.MORSE_NETWORK?.trim() === "mainnet" ? "mainnet" : "testnet";
  const epochsRaw = Number(e.MORSE_EPOCHS ?? DEFAULT_MORSE_EPOCHS);
  const epochs = Number.isFinite(epochsRaw) && epochsRaw >= 1 && epochsRaw <= 50 ? Math.floor(epochsRaw) : DEFAULT_MORSE_EPOCHS;
  return {
    network,
    privateKey: readKeyFromEnv(e),
    publicationId: e.MORSE_PUBLICATION_ID?.trim() || e.NEXT_PUBLIC_MORSE_PUBLICATION_ID?.trim() || null,
    publisherCapId: e.MORSE_PUBLISHER_CAP_ID?.trim() || null,
    collectionName: e.MORSE_COLLECTION?.trim() || DEFAULT_MORSE_COLLECTION,
    epochs,
  };
}

export function isMorseReadConfigured(cfg: MorseEnvConfig = morseEnvConfig()): boolean {
  return Boolean(cfg.publicationId);
}

export function isMorseWriteConfigured(cfg: MorseEnvConfig = morseEnvConfig()): boolean {
  return Boolean(cfg.privateKey && cfg.publicationId && cfg.publisherCapId);
}

export function suiscanUrl(network: MorseNetwork, kind: "tx" | "object", id: string): string {
  const base = network === "mainnet" ? "https://suiscan.xyz/mainnet" : "https://suiscan.xyz/testnet";
  return `${base}/${kind}/${id}`;
}

export function walrusAggregatorBlobUrl(network: MorseNetwork, blobId: string): string {
  const base =
    network === "mainnet"
      ? "https://aggregator.walrus-mainnet.walrus.space"
      : "https://aggregator.walrus-testnet.walrus.space";
  return `${base}/v1/blobs/${encodeURIComponent(blobId)}`;
}

/** Pure builder: wraps a sealed Mimir Proof-of-Reasoning bundle with its Arc settlement metadata. */
export function buildMorseVerdictPayload(input: {
  arcNetwork: "testnet" | "mainnet";
  chainId: number;
  contract: string;
  kind: "vs" | "pool";
  marketId: number;
  txHash: string;
  evidenceHash: string;
  explorerTxUrl: string;
  side: number;
  confidence: number;
  summary: string;
  bundle: VerdictBundle;
  archivedAt?: number;
}): MorseVerdictPayload {
  const computed = "0x" + bundleHash(input.bundle);
  return {
    schema: MORSE_VERDICT_SCHEMA,
    archivedAt: input.archivedAt ?? Date.now(),
    arc: {
      network: input.arcNetwork,
      chainId: input.chainId,
      contract: input.contract,
      kind: input.kind,
      marketId: input.marketId,
      txHash: input.txHash,
      evidenceHash: input.evidenceHash.toLowerCase(),
      explorerTxUrl: input.explorerTxUrl,
    },
    verdict: {
      side: input.side,
      confidence: input.confidence,
      summary: input.summary,
    },
    proofOfReasoning: {
      version: input.bundle.version,
      root: computed.toLowerCase(),
      bundle: input.bundle,
    },
  };
}

/** Pure deterministic check: recomputes the Proof-of-Reasoning Merkle root and compares with Arc's committed hash. */
export function verifyMorseVerdictPayload(
  payload: unknown,
  expectedArcEvidenceHash?: string,
): VerifiedMorseVerdict["verification"] {
  if (!payload || typeof payload !== "object") {
    return { valid: false, recomputedRoot: null, expectedRoot: expectedArcEvidenceHash ?? null, reason: "Payload is not an object" };
  }
  const p = payload as Partial<MorseVerdictPayload>;
  if (p.schema !== MORSE_VERDICT_SCHEMA || !p.proofOfReasoning?.bundle || !p.arc?.evidenceHash) {
    return { valid: false, recomputedRoot: null, expectedRoot: expectedArcEvidenceHash ?? null, reason: "Missing Mimir verdict schema fields" };
  }
  const recomputed = ("0x" + bundleHash(p.proofOfReasoning.bundle)).toLowerCase();
  const committed = p.arc.evidenceHash.toLowerCase();
  const expected = (expectedArcEvidenceHash ?? committed).toLowerCase();

  if (recomputed !== committed) {
    return {
      valid: false,
      recomputedRoot: recomputed,
      expectedRoot: expected,
      reason: "Recomputed Proof-of-Reasoning root does not match payload arc.evidenceHash",
    };
  }
  if (expectedArcEvidenceHash && recomputed !== expected) {
    return {
      valid: false,
      recomputedRoot: recomputed,
      expectedRoot: expected,
      reason: "Recomputed Proof-of-Reasoning root does not match on-chain Arc evidenceHash",
    };
  }
  return { valid: true, recomputedRoot: recomputed, expectedRoot: expected };
}

async function createMorseClients(network: MorseNetwork) {
  const [{ SuiGrpcClient }, morse] = await Promise.all([
    import("@mysten/sui/grpc"),
    import("@arcadiasystems/morse-sdk"),
  ]);
  const pkg = morse.morseConfig({ network });
  const suiClient = new SuiGrpcClient({ network, baseUrl: pkg.rpcUrl });
  const reader = morse.RpcPublicationReader.fromMorseConfig(pkg, suiClient);
  const walrusReader = morse.HttpAggregatorReadAdapter.fromMorseConfig(pkg, suiClient);
  return { pkg, suiClient, reader, walrusReader, morse };
}

/** One-time bootstrap: creates a Morse Publication and `verdicts` Collection on Sui + Walrus. */
export async function bootstrapMorsePublication(opts: {
  privateKey: string;
  network?: MorseNetwork;
  name?: string;
  slug?: string;
  collectionName?: string;
}) {
  const network = opts.network ?? "testnet";
  const { pkg, suiClient, morse } = await createMorseClients(network);
  const adapter = morse.KeypairAdapter.fromSecretKey(opts.privateKey, suiClient);
  const slug = opts.slug ?? `mimir-arc-verdicts-${Date.now()}`;
  const collectionName = opts.collectionName ?? DEFAULT_MORSE_COLLECTION;

  const pub = await morse.createPublication(adapter, pkg, {
    name: opts.name ?? "Mimir Arc Proof-of-Reasoning Archive",
    slug,
  });

  await morse.createCollection(adapter, pkg, {
    publicationId: pub.publicationId,
    publisherCapId: pub.publisherCapId,
    name: collectionName,
    storageMode: "blob",
  });

  return {
    network,
    slug,
    publicationId: pub.publicationId as string,
    publisherCapId: pub.publisherCapId as string,
    collectionName,
    suiscanPubUrl: suiscanUrl(network, "object", pub.publicationId as string),
  };
}

/** Uploads a sealed Arc verdict + Proof-of-Reasoning bundle to Walrus through Morse. */
export async function publishVerdictToMorse(
  payload: MorseVerdictPayload,
  cfg: MorseEnvConfig = morseEnvConfig(),
): Promise<MorseArchiveReceipt> {
  if (!cfg.privateKey || !cfg.publicationId || !cfg.publisherCapId) {
    throw new Error("Morse write config incomplete: set MORSE_SUI_PRIVATE_KEY, MORSE_PUBLICATION_ID and MORSE_PUBLISHER_CAP_ID");
  }
  const check = verifyMorseVerdictPayload(payload);
  if (!check.valid) throw new Error(`Refusing to archive invalid verdict bundle: ${check.reason}`);

  const [{ Ed25519Keypair }, { pkg, suiClient, morse }] = await Promise.all([
    import("@mysten/sui/keypairs/ed25519"),
    createMorseClients(cfg.network),
  ]);
  const keypair = Ed25519Keypair.fromSecretKey(cfg.privateKey);
  const adapter = morse.KeypairAdapter.fromSecretKey(cfg.privateKey, suiClient);
  const uploadRelayHost =
    process.env.MORSE_UPLOAD_RELAY?.trim() ||
    (cfg.network === "testnet" ? "https://upload-relay.testnet.walrus.space" : "https://upload-relay.mainnet.walrus.space");
  const walrusWriter = morse.DefaultWalrusWriteAdapter.fromConfig(
    {
      network: cfg.network,
      suiClient,
      uploadRelay: { host: uploadRelayHost, sendTip: { max: 1_000_000 } },
    },
    keypair,
  );

  const entryName = `arc-${payload.arc.network}-${payload.arc.kind}-${payload.arc.marketId}-${Date.now()}`;
  const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));

  const res = await morse.addEntryFromBytes(adapter, pkg, {
    walrus: walrusWriter,
    publicationId: cfg.publicationId as PublicationId,
    publisherCapId: cfg.publisherCapId as PublisherCapId,
    collectionName: cfg.collectionName,
    name: entryName,
    bytes,
    contentType: "application/json",
    upload: { epochs: cfg.epochs, deletable: true },
  });

  return {
    network: cfg.network,
    publicationId: cfg.publicationId,
    collectionName: cfg.collectionName,
    entryId: res.entryId,
    revisionId: res.revisionId,
    digest: res.digest,
    blobObjectId: res.blobObjectId as string,
    blobId: res.blobId as string,
    evidenceHash: payload.arc.evidenceHash,
    suiscanTxUrl: suiscanUrl(cfg.network, "tx", res.digest),
    suiscanObjectUrl: suiscanUrl(cfg.network, "object", res.blobObjectId as string),
    suiscanPubUrl: suiscanUrl(cfg.network, "object", cfg.publicationId),
    walrusAggregatorUrl: walrusAggregatorBlobUrl(cfg.network, res.blobId as string),
  };
}

/** Reads and verifies a single Morse verdict entry from Sui + Walrus. */
export async function readAndVerifyMorseVerdict(
  entryId: number,
  cfg: MorseEnvConfig = morseEnvConfig(),
  expectedArcEvidenceHash?: string,
): Promise<VerifiedMorseVerdict> {
  if (!cfg.publicationId) throw new Error("MORSE_PUBLICATION_ID is not configured");
  const { reader, walrusReader } = await createMorseClients(cfg.network);
  const entry = await reader.getEntry(cfg.publicationId as PublicationId, cfg.collectionName, entryId);
  const rev = entry.revisions[entry.publicHead ?? entry.revisions.length - 1];
  if (!rev) {
    return {
      entryId,
      name: entry.name,
      author: "",
      blobObjectId: null,
      suiscanObjectUrl: null,
      payload: null,
      verification: { valid: false, recomputedRoot: null, expectedRoot: expectedArcEvidenceHash ?? null, reason: "No revision found" },
    };
  }
  const blobObjectId = rev.blobRef.kind === "blob" ? (rev.blobRef.blobObjectId as BlobObjectId as string) : null;
  const raw = await walrusReader.readBlobRef(rev.blobRef);
  let payload: MorseVerdictPayload | null = null;
  try {
    payload = JSON.parse(new TextDecoder().decode(raw)) as MorseVerdictPayload;
  } catch {
    return {
      entryId,
      name: entry.name,
      author: rev.author,
      blobObjectId,
      suiscanObjectUrl: blobObjectId ? suiscanUrl(cfg.network, "object", blobObjectId) : null,
      payload: null,
      verification: { valid: false, recomputedRoot: null, expectedRoot: expectedArcEvidenceHash ?? null, reason: "Walrus blob is not valid JSON" },
    };
  }
  const verification = verifyMorseVerdictPayload(payload, expectedArcEvidenceHash);
  return {
    entryId,
    name: entry.name,
    author: rev.author,
    blobObjectId,
    suiscanObjectUrl: blobObjectId ? suiscanUrl(cfg.network, "object", blobObjectId) : null,
    payload,
    verification,
  };
}

/** Lists and independently verifies recent entries in the Morse publication's verdicts collection. */
export async function listMorseVerdicts(
  cfg: MorseEnvConfig = morseEnvConfig(),
  limit = 20,
): Promise<VerifiedMorseVerdict[]> {
  if (!cfg.publicationId) return [];
  const { reader } = await createMorseClients(cfg.network);
  const page = await reader.listEntries(cfg.publicationId as PublicationId, cfg.collectionName, { limit });
  const ids = [...page.results].sort((a, b) => b.id - a.id).map((entry) => entry.id);
  const out = await Promise.all(
    ids.map((id) =>
      readAndVerifyMorseVerdict(id, cfg).catch((err): VerifiedMorseVerdict => ({
        entryId: id,
        name: `entry-${id}`,
        author: "",
        blobObjectId: null,
        suiscanObjectUrl: null,
        payload: null,
        verification: {
          valid: false,
          recomputedRoot: null,
          expectedRoot: null,
          reason: err instanceof Error ? err.message : "Failed to fetch Walrus blob",
        },
      })),
    ),
  );
  return out;
}
