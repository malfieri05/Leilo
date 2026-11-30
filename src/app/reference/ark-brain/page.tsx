import type { Metadata } from "next";
import { ArkBrainView } from "@/components/ark-brain-view";
import { loadArkBrainOverview } from "@/lib/sources/ark-brain/overview";

export const metadata: Metadata = {
  title: "ARK Brain",
  description: "Live company knowledge from Weston's Google Doc, synced into ARK.",
};

export default async function ArkBrainReferencePage() {
  const overview = await loadArkBrainOverview();
  return <ArkBrainView overview={overview} />;
}