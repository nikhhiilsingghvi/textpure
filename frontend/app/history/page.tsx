import type { Metadata } from "next";
import { History } from "@/components/account";

export const metadata: Metadata = { title: "Document History" };

export default function HistoryPage() {
  return <History />;
}
