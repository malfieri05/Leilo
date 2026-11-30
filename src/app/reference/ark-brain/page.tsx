import { Suspense } from "react";
import type { Metadata } from "next";
import { ArkBrainDocument, ArkBrainView } from "@/components/ark-brain-view";
import { loadArkBrainBody, loadArkBrainMeta } from "@/lib/sources/ark-brain/overview";

export const metadata: Metadata = {
  title: "ARK Brain",
  description: "Live company knowledge from Weston's Google Doc, synced into ARK.",
};

export default function ArkBrainReferencePage() {
  return (
    <>
      <Suspense fallback={<p className="text-sm text-muted">Loading ARK Brain…</p>}>
        <ArkBrainHeader />
      </Suspense>
      <Suspense fallback={<p className="mt-4 text-sm text-muted">Loading document text…</p>}>
        <ArkBrainText />
      </Suspense>
    </>
  );
}

async function ArkBrainHeader() {
  const overview = await loadArkBrainMeta();
  return <ArkBrainView overview={overview} />;
}

async function ArkBrainText() {
  const body = await loadArkBrainBody();
  return <ArkBrainDocument body={body} />;
}
