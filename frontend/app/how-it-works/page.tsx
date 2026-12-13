import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "How It Works" };

const STEPS = [
  ["Intake", "The server checks the file's real type and size, then extracts its text. Pasted text is taken exactly as sent."],
  ["Preserve", "The original is fingerprinted with SHA-256 and stored. It is never edited."],
  ["Segment", "The text is split into paragraphs, long ones into groups of sentences. Short headings, lists and table rows are set aside."],
  ["Rewrite", "A language model edits each piece, with the preceding text as context. Strict mode skips this and the next step."],
  ["Check", "Numbers, citations, names, negations and length are compared, and the model reads both again. A piece that fails twice stays original."],
  ["Compare", "You review the highlighted changes side by side, then download or copy the result."],
];

export default function HowItWorks() {
  return (
    <>
      <PageHeader title="From draft to natural writing" intro="The pipeline runs in this order, and the workspace shows each stage as it happens." />
      <div className="bg-paper py-20 text-ink">
        <ol className="shell border-t border-ink/15">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="border-b border-ink/15">
              <Reveal className="grid gap-3 py-10 md:grid-cols-[6rem_18rem_1fr]">
                <span className="font-display text-4xl text-violet">{i + 1}</span>
                <h2 className="text-3xl font-medium">{title}</h2>
                <p className="max-w-[55ch] text-lg text-mute">{body}</p>
              </Reveal>
            </li>
          ))}
        </ol>
        <Reveal className="shell mt-16 max-w-3xl">
          <h2 className="text-3xl font-semibold">What the checks cannot do</h2>
          <p className="mt-4 text-mute">
            They cannot prove the meaning is unchanged, so read every change. They also cannot promise how an AI
            detector will judge the result: detectors are inconsistent and cannot establish who wrote something.
            Follow the rules of your school or workplace about using AI help.
          </p>
          <Button asChild className="mt-8" size="lg"><Link href="/workspace">Try it on your own text</Link></Button>
        </Reveal>
      </div>
    </>
  );
}
