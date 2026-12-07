/**
 * One-time bootstrap: creates the Mimir Proof-of-Reasoning Publication and `verdicts` Collection
 * on Sui Testnet through Morse (`@arcadiasystems/morse-sdk`), then prints the env lines.
 *
 * Usage:
 *   MORSE_SUI_KEY_FILE=.keys/morse-sui-testnet.key node --import tsx scripts/arc/morse-setup.mts
 */
import { readFileSync } from "node:fs";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { bootstrapMorsePublication } from "../../lib/morse/walrus";

const e = process.env;
const keyFile = e.MORSE_SUI_KEY_FILE?.trim();
const privateKey = (keyFile ? readFileSync(keyFile, "utf8") : (e.MORSE_SUI_PRIVATE_KEY ?? "")).trim();
if (!privateKey) throw new Error("Set MORSE_SUI_PRIVATE_KEY or MORSE_SUI_KEY_FILE");

const kp = Ed25519Keypair.fromSecretKey(privateKey);
const network = e.MORSE_NETWORK?.trim() === "mainnet" ? "mainnet" : "testnet";
console.log(`Bootstrapping Morse publication on Sui ${network} as ${kp.toSuiAddress()}...`);

const res = await bootstrapMorsePublication({
  privateKey,
  network,
  name: "Mimir Arc Proof-of-Reasoning Archive",
  slug: e.MORSE_SLUG?.trim() || `mimir-arc-verdicts-${Date.now()}`,
  collectionName: e.MORSE_COLLECTION?.trim() || "verdicts",
});

console.log("\n=== Morse Publication Ready ===");
console.log(`SuiScan: ${res.suiscanPubUrl}`);
console.log("\n=== Add to .env.local / Vercel ===");
console.log(`MORSE_NETWORK=${res.network}`);
console.log(`MORSE_PUBLICATION_ID=${res.publicationId}`);
console.log(`NEXT_PUBLIC_MORSE_PUBLICATION_ID=${res.publicationId}`);
console.log(`MORSE_PUBLISHER_CAP_ID=${res.publisherCapId}`);
console.log(`MORSE_COLLECTION=${res.collectionName}`);
console.log(`MORSE_EPOCHS=3`);
