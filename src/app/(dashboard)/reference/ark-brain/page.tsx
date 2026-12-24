import type { Metadata } from "next";
import { ArkBrainView } from "@/components/ark-brain-view";
import { arkBrainDocumentOpenUrl } from "@/lib/sources/ark-brain/doc-config";

export const metadata: Metadata = {
  title: "ARK Brain",
  description: "What ARK Brain is, and the link to it.",
};

/** The doc's text still syncs to the database (Data Sources > ARK Brain) for Ask ARK; this page only links to the doc. */
export default function ArkBrainReferencePage() {
  return <ArkBrainView docUrl={arkBrainDocumentOpenUrl()} />;
}
