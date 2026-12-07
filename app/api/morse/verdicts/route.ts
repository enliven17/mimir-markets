/**
 * GET /api/morse/verdicts
 *
 * Reads Mimir Proof-of-Reasoning verdict archives directly from Sui Testnet (Morse) and Walrus
 * Testnet, recomputes each bundle's Merkle root independently, and returns verification results.
 */
import { NextResponse } from "next/server";

import { MARKET_CHAINS } from "@/lib/chains/registry";
import {
  isMorseReadConfigured,
  isMorseWriteConfigured,
  listMorseVerdicts,
  morseEnvConfig,
  suiscanUrl,
} from "@/lib/morse/walrus";
import { allowRequest, clientIp, tooManyRequests } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await allowRequest("morse-verdicts", clientIp(req), 30, 60_000))) return tooManyRequests(30);
  const cfg = morseEnvConfig();
  const arc = MARKET_CHAINS.chains.arc;

  if (!isMorseReadConfigured(cfg)) {
    return NextResponse.json({
      success: true,
      data: {
        configured: false,
        writable: false,
        network: cfg.network,
        publicationId: null,
        collectionName: cfg.collectionName,
        suiscanPubUrl: null,
        arc: {
          network: arc.network,
          chainId: arc.chainId,
          explorer: arc.explorer,
          mimirV3: arc.contracts.mimirV3,
          mimirPool: arc.contracts.mimirPool,
        },
        verdicts: [],
      },
    });
  }

  try {
    const sp = new URL(req.url).searchParams;
    const limit = Math.min(Math.max(Number(sp.get("limit") ?? 20) || 20, 1), 50);
    const verdicts = await listMorseVerdicts(cfg, limit);
    return NextResponse.json(
      {
        success: true,
        data: {
          configured: true,
          writable: isMorseWriteConfigured(cfg),
          network: cfg.network,
          publicationId: cfg.publicationId,
          collectionName: cfg.collectionName,
          suiscanPubUrl: cfg.publicationId ? suiscanUrl(cfg.network, "object", cfg.publicationId) : null,
          arc: {
            network: arc.network,
            chainId: arc.chainId,
            explorer: arc.explorer,
            mimirV3: arc.contracts.mimirV3,
            mimirPool: arc.contracts.mimirPool,
          },
          verdicts,
        },
      },
      { headers: { "cache-control": "public, s-maxage=15" } },
    );
  } catch (err) {
    console.error("[morse/verdicts] read failed:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to read Morse verdicts" },
      { status: 502 },
    );
  }
}
