"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { ExternalMark } from "@/components/ExternalMark";

interface VerifiedEntry {
  entryId: number;
  name: string;
  author: string;
  blobObjectId: string | null;
  suiscanObjectUrl: string | null;
  payload: {
    archivedAt: number;
    arc: {
      network: string;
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
      bundle?: { claim?: { question?: string } };
    };
  } | null;
  verification: {
    valid: boolean;
    recomputedRoot: string | null;
    expectedRoot: string | null;
    reason?: string;
  };
}

interface MorseIndexResponse {
  configured: boolean;
  writable: boolean;
  network: string;
  publicationId: string | null;
  collectionName: string;
  suiscanPubUrl: string | null;
  arc: {
    network: string;
    chainId: number;
    explorer: string;
    mimirV3: string | null;
    mimirPool: string | null;
  };
  verdicts: VerifiedEntry[];
}

const short = (s: string) => (s.length > 16 ? `${s.slice(0, 8)}…${s.slice(-6)}` : s);

export default function WalrusArchiveClient() {
  const [data, setData] = useState<MorseIndexResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<"pool" | "vs">("pool");
  const [marketId, setMarketId] = useState("1");
  const [archiving, setArchiving] = useState(false);
  const [archiveMsg, setArchiveMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/morse/verdicts?limit=25");
      const json = (await res.json()) as { success?: boolean; data?: MorseIndexResponse; error?: string };
      if (!res.ok || !json.success || !json.data) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Walrus archive");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    setArchiving(true);
    setArchiveMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/morse/archive", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, marketId: Number(marketId) }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: { entryId: number; blobId: string; suiscanTxUrl: string };
        error?: string;
      };
      if (!res.ok || !json.success || !json.data) throw new Error(json.error || `HTTP ${res.status}`);
      setArchiveMsg(`Archived entry #${json.data.entryId} on Walrus (blob ${short(json.data.blobId)})`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archive failed");
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-8 py-8">
      <header className="grid gap-3">
        <p className="m-0 font-mono text-[12px] uppercase tracking-[0.2em] text-coral">
          Arc Testnet USDC × Walrus Testnet (Morse)
        </p>
        <h1 className="m-0 font-display text-app-h1 text-cream">Proof-of-Reasoning Blob Archive</h1>
        <p className="m-0 max-w-[66ch] text-[15px] leading-relaxed text-muted">
          Mimir settles native USDC prediction markets on Arc and commits a 32-byte Proof-of-Reasoning Merkle root on-chain.
          Through <strong className="text-cream">Morse (morsecms.xyz)</strong>, the full canonical audit bundle is archived on{" "}
          <strong className="text-cream">Walrus</strong> decentralized storage and anchored on Sui — so anyone can fetch the blob,
          recompute the Merkle root, and verify the verdict without trusting Mimir&apos;s servers.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/arena" className="rounded-full bg-coral px-5 py-2 text-[14px] font-medium text-[#160909]">
            Open Arc Arena
          </Link>
          <Link href="/arena/create" className="rounded-full border border-line px-5 py-2 text-[14px] text-cream hover:border-cream/40">
            Create USDC Market
          </Link>
          {data?.suiscanPubUrl ? (
            <a
              href={data.suiscanPubUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-line px-5 py-2 font-mono text-[13px] text-coral hover:border-coral"
            >
              Morse Publication on SuiScan <ExternalMark />
            </a>
          ) : null}
        </div>
      </header>

      {data ? (
        <section className="grid gap-3 rounded-xl bg-panel p-5 sm:grid-cols-3">
          <div className="grid gap-1">
            <span className="font-mono text-[11px] uppercase tracking-wider text-dim">Arc Network</span>
            <span className="text-[14px] text-cream">
              Arc {data.arc.network} (chain {data.arc.chainId})
            </span>
            <span className="font-mono text-[11px] text-muted">Native USDC · 18 decimals</span>
          </div>
          <div className="grid gap-1">
            <span className="font-mono text-[11px] uppercase tracking-wider text-dim">Morse Publication</span>
            {data.publicationId && data.suiscanPubUrl ? (
              <a href={data.suiscanPubUrl} target="_blank" rel="noreferrer" className="font-mono text-[13px] text-coral hover:underline">
                {short(data.publicationId)} <ExternalMark />
              </a>
            ) : (
              <span className="text-[13px] text-muted">Not bootstrapped yet</span>
            )}
            <span className="font-mono text-[11px] text-muted">
              Sui {data.network} · collection: {data.collectionName}
            </span>
          </div>
          <div className="grid gap-1">
            <span className="font-mono text-[11px] uppercase tracking-wider text-dim">Verified Blobs</span>
            <span className="text-[18px] font-medium text-win">
              {data.verdicts.filter((v) => v.verification.valid).length} / {data.verdicts.length}
            </span>
            <span className="font-mono text-[11px] text-muted">Live Merkle recomputation</span>
          </div>
        </section>
      ) : null}

      {data?.writable ? (
        <form onSubmit={onArchive} className="grid gap-3 rounded-xl border border-line bg-panel p-5 sm:grid-cols-[auto_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-[12px] text-muted">
            Market kind
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as "pool" | "vs")}
              className="rounded-lg border border-line bg-ink-deep px-3 py-2 text-[14px] text-cream"
            >
              <option value="pool">Pool (MimirPool)</option>
              <option value="vs">VS (MimirV3)</option>
            </select>
          </label>
          <label className="grid gap-1 text-[12px] text-muted">
            Settled Arc Market ID
            <input
              type="number"
              min={0}
              value={marketId}
              onChange={(e) => setMarketId(e.target.value)}
              className="rounded-lg border border-line bg-ink-deep px-3 py-2 font-mono text-[14px] text-cream"
            />
          </label>
          <button
            type="submit"
            disabled={archiving}
            className="rounded-full bg-coral px-5 py-2.5 text-[14px] font-medium text-[#160909] disabled:opacity-60"
          >
            {archiving ? "Uploading to Walrus…" : "Archive to Walrus via Morse"}
          </button>
        </form>
      ) : null}

      {archiveMsg ? <p className="m-0 rounded-lg bg-win/10 px-4 py-2.5 text-[13px] text-win">{archiveMsg}</p> : null}
      {error ? <p className="m-0 rounded-lg bg-danger/10 px-4 py-2.5 text-[13px] text-danger">{error}</p> : null}

      <section className="grid gap-4">
        <div className="flex items-baseline justify-between">
          <h2 className="m-0 font-display text-[1.25rem] text-cream">Archived Verdicts on Walrus</h2>
          <button type="button" onClick={() => void load()} disabled={loading} className="text-[13px] text-coral hover:underline">
            {loading ? "Refreshing…" : "Refresh from Sui + Walrus"}
          </button>
        </div>

        {loading && !data ? (
          <p className="m-0 text-[14px] text-muted">Reading entries from Sui Testnet and Walrus Aggregator…</p>
        ) : data && data.verdicts.length === 0 ? (
          <div className="rounded-xl bg-panel p-6 text-[14px] text-muted">
            No verdict blobs archived in this Morse publication yet. Settle an Arc market or run{" "}
            <code className="rounded bg-ink-deep px-1.5 py-0.5 font-mono text-[12px] text-cream">scripts/arc/morse-e2e.mts</code>.
          </div>
        ) : (
          <div className="grid gap-3">
            {data?.verdicts.map((v) => (
              <article key={v.entryId} className="grid gap-2.5 rounded-xl bg-panel p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] text-dim">Morse Entry #{v.entryId}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] ${
                        v.verification.valid ? "bg-win/15 text-win" : "bg-danger/15 text-danger"
                      }`}
                    >
                      {v.verification.valid ? "MERKLE VERIFIED" : "INVALID"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 font-mono text-[12px]">
                    {v.payload?.arc.explorerTxUrl ? (
                      <a href={v.payload.arc.explorerTxUrl} target="_blank" rel="noreferrer" className="text-coral hover:underline">
                        Arc Tx {short(v.payload.arc.txHash)} <ExternalMark />
                      </a>
                    ) : null}
                    {v.suiscanObjectUrl && v.blobObjectId ? (
                      <a href={v.suiscanObjectUrl} target="_blank" rel="noreferrer" className="text-cream hover:underline">
                        Walrus Blob {short(v.blobObjectId)} <ExternalMark />
                      </a>
                    ) : null}
                  </div>
                </div>

                <h3 className="m-0 text-[15px] text-cream">
                  {v.payload?.proofOfReasoning.bundle?.claim?.question ?? v.name}
                </h3>
                {v.payload ? (
                  <p className="m-0 text-[13px] leading-relaxed text-muted">{v.payload.verdict.summary}</p>
                ) : null}
                <p className="m-0 break-all font-mono text-[11px] text-dim">
                  Proof-of-Reasoning root: {v.verification.recomputedRoot ?? "—"}
                </p>
                {v.verification.reason ? <p className="m-0 text-[12px] text-danger">{v.verification.reason}</p> : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
