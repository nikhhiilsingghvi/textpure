import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Features" };

const GROUPS = [
  { title: "Reading documents", items: [
    ["PDF, DOCX, TXT and pasted text", "Real parsing on the server, with each file's contents checked against its extension."],
    ["Drag and drop", "Drop a file on the analyzer. Upload progress reflects bytes actually sent."],
    ["Paragraph navigation", "Jump to any paragraph, with live word and character counts."] ] },
  { title: "Understanding the writing", items: [
    ["Five measured signals", "Sentence-length variation, repetition, stock phrasing, transition openings and vocabulary uniformity."],
    ["A range, not a verdict", "Every estimate carries an uncertainty range and a confidence level that is never high."],
    ["Passage-level reasons", "Select a highlighted sentence to see exactly why it was flagged."],
    ["Sentence rhythm chart", "See the length of every sentence and jump to it."] ] },
  { title: "Protecting the original", items: [
    ["SHA-256 fingerprints", "Taken of both your file and its extracted text. Your browser can check them independently."],
    ["Immutable storage", "The application, and on PostgreSQL the database itself, refuse edits to stored content."],
    ["Checked exports", "A download is blocked if any integrity check fails."],
    ["Automatic deletion", "Content is removed when your plan's retention period ends."] ] },
  { title: "Keeping and sharing results", items: [
    ["Reports", "Export the analysis as PDF or JSON, or copy a short summary."],
    ["History", "Search, reopen and delete past analyses."],
    ["Text exports", "TXT, DOCX or PDF copies of the extracted text. Layout may differ from your source file."] ] },
];

export default function Features() {
  return (
    <>
      <PageHeader title="Everything it does, and nothing it pretends to" intro="Built for people who want evidence about a document without anyone touching the document." />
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
          <Button asChild size="lg"><Link href="/analyzer">Try the analyzer</Link></Button>
        </div>
      </div>
    </>
  );
}
