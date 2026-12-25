import type { Metadata } from "next";
import { GreenspoonView } from "@/components/greenspoon-view";

export const metadata: Metadata = { title: "Greenspoon" };

export default function GreenspoonPage() {
  return <GreenspoonView />;
}
