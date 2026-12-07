import { pageMeta } from "@/lib/seo";
import WalrusArchiveClient from "@/components/morse/WalrusArchiveClient";

export const metadata = pageMeta({
  path: "/walrus",
  title: "Arc × Walrus Proof-of-Reasoning Archive · Mimir",
  description:
    "Native USDC prediction markets on Arc Testnet with Proof-of-Reasoning audit bundles archived on Walrus Testnet through Morse (morsecms.xyz).",
});

export default function WalrusPage() {
  return <WalrusArchiveClient />;
}
