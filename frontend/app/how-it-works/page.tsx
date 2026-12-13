import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "How It Works" };

const STEPS = [
  ["Intake", "The server checks the file's real type and size, then extracts its text. Pasted text is taken exactly as sent."],
  ["Fingerprint", "A SHA-256 hash is computed for the file and for the text, and both are stored with the original."],
  ["Structure", "Paragraphs and sentences are located as positions inside the text. The text itself is not cut up or cleaned."],
  ["Signals", "Five measurements are taken, each scored from 0 to 100 and weighted into one estimate."],
  ["Uncertainty", "The range widens for short text and when the signals disagree. Under 80 words there is no estimate."],
  ["Verification", "The stored copy is hashed, re-extracted and recounted. Only if every check passes is it marked preserved."],
];

export default function HowItWorks() {
  return (
    <>
      <PageHeader title="From upload to evidence" intro="The pipeline runs in this order every time, and the analyzer shows each stage as it happens." />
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
          <h2 className="text-3xl font-semibold">What the estimate cannot do</h2>
          <p className="mt-4 text-mute">
            It cannot identify an author. It has not been tested against a labelled collection of human and AI
            writing, so its error rate is unknown. Careful formal writing, technical prose and writing in a second
            language can all score high. Treat a result as a reason to read more closely, never as a finding
            against a person.
          </p>
          <Button asChild className="mt-8" size="lg"><Link href="/analyzer">Run it on your own text</Link></Button>
        </Reveal>
      </div>
    </>
  );
}
