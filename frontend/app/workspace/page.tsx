import type { Metadata } from "next";
import { Suspense } from "react";
import { Workspace } from "@/components/workspace";

export const metadata: Metadata = { title: "Workspace" };

export default function WorkspacePage() {
  return <Suspense><Workspace /></Suspense>;
}
