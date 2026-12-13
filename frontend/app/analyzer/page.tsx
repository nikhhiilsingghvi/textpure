import type { Metadata } from "next";
import { Suspense } from "react";
import { Analyzer } from "@/components/analyzer";

export const metadata: Metadata = { title: "Analyzer" };

export default function AnalyzerPage() {
  return <Suspense><Analyzer /></Suspense>;
}
