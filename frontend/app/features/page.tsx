import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Features" };

const GROUPS = [
  { title: "Adding your writing", items: [
    ["PDF, DOCX, TXT and pasted text", "Real parsing on the server, with each file's contents checked against its extension."],
    ["Preview before processing", "See the extracted text and its word count before anything happens."] ] },
  { title: "Natural rewriting", items: [
    ["Paragraph by paragraph", "Paragraph breaks stay where they were. Headings, lists and table rows are left alone."],
    ["Five tones", "Keep your own, or choose professional, conversational, academic or plain."],
    ["Checked changes", "Numbers, citations, names, negations and length are compared. A failed paragraph keeps your original."],
    ["Side-by-side comparison", "Every insertion and deletion is highlighted."] ] },
  { title: "Protecting the original", items: [
    ["Strict mode", "Changes nothing, and verifies the text with SHA-256 fingerprints."],
    ["Immutable storage", "A rewrite is stored beside your original, never over it."],
    ["Automatic deletion", "Content is removed when your plan's retention period ends."] ] },
  { title: "Taking it with you", items: [
    ["DOCX, PDF and TXT", "A DOCX upload keeps its styles where possible. Other layouts are rebuilt."],
    ["Copy and history", "Copy the text, or sign in to reopen past documents."] ] },
];

export default function Features() {
  return (
    <>
      <PageHeader title="Everything it does, and nothing it pretends to" intro="Natural rewriting you can inspect line by line, with your original kept safe." />
      <div className="bg-paper py-20 text-ink">
        <div className="shell space-y-20">
          {GROUPS.map((group) => (
            <section key={group.title} className="grid gap-8 lg:grid-cols-[18rem_1fr]">
              <Reveal><h2 className="text-3xl font-semibold lg:sticky lg:top-24">{group.title}</h2></Reveal>
              <dl className="grid gap-x-10 sm:grid-cols-2">
                {group.items.map(([name, body], i) => (
                  <Reveal key={name} delay={(i % 2) * 0.08} className="border-t border-ink/15 py-6">
                    <dt className="text-lg font-medium">{name}</dt>
                    <dd className="mt-2 text-mute">{body}</dd>
                  </Reveal>
                ))}
              </dl>
            </section>
          ))}
          <Button asChild size="lg"><Link href="/workspace">Open the workspace</Link></Button>
        </div>
      </div>
    </>
  );
}
