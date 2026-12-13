"use client";

import * as Accordion from "@radix-ui/react-accordion";
import { motion } from "framer-motion";
import { Fingerprint, Lock, PenOff, Plus, ScanText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { sha256 } from "@/lib/utils";
import { HeroScan } from "./hero-scan";
import { Reveal } from "./reveal";
import { Button } from "./ui/button";

const HEADLINE = ["AI-generated or not.", "Your content stays yours."];

const TRUST = [
  { icon: Fingerprint, title: "Original-content preservation", body: "Every document is fingerprinted on arrival." },
  { icon: Lock, title: "Secure document processing", body: "File checks, size limits and automatic deletion." },
  { icon: ScanText, title: "Transparent analysis", body: "Each signal is named, measured and explained." },
  { icon: PenOff, title: "No automatic rewriting", body: "There is no code path that edits your words." },
];

const FAQ = [
  ["Can TextPure prove that a person or an AI wrote something?", "No. No tool can do that with certainty. TextPure estimates how strongly the writing shows patterns common in AI text, gives a range, and shows you the passages behind it."],
  ["How accurate is the estimate?", "It has not been measured against a labelled dataset, so we do not quote an accuracy figure. The current engine is a set of transparent linguistic heuristics, labelled experimental everywhere it appears."],
  ["Will it rewrite or improve my text?", "No. TextPure reads your document and reports on it. It never changes the words."],
  ["Why can an exported file look different from mine?", "Downloading the original returns your exact file. A text export to DOCX or PDF is a new file built from the extracted text, so fonts, layout, images and tables may differ."],
  ["Is my document used to train a model?", "No. Documents are not used for training and are not sent to any AI service."],
  ["How long is my document kept?", "One hour without an account, 24 hours on Free, 30 days on Pro and 90 days on Business. You can delete it sooner."],
];

function TamperDemo() {
  const original = "The bridge opened in 1932 and carries eight lanes of traffic.";
  const [text, setText] = useState(original);
  const [hashes, setHashes] = useState<[string | null, string | null]>([null, null]);
  useEffect(() => {
    Promise.all([sha256(original), sha256(text)]).then(setHashes);
  }, [text]);
  const same = text === original;
  return (
    <div className="rounded-xl border border-ink/12 bg-sheet p-6 md:p-8">
      <label htmlFor="tamper" className="text-sm font-medium">Change one character and watch the fingerprint</label>
      <textarea id="tamper" value={text} onChange={(e) => setText(e.target.value)} rows={3}
        className="mt-3 w-full resize-none rounded-md border border-ink/15 bg-white p-4 text-lg leading-7" />
      <dl className="meta mt-4 space-y-3">
        <div><dt className="text-mute">Original</dt><dd className="break-all">{hashes[0] ?? "needs HTTPS or localhost"}</dd></div>
        <div><dt className="text-mute">Now</dt><dd className={same ? "break-all" : "break-all text-violet"}>{hashes[1] ?? ""}</dd></div>
      </dl>
      <p className="mt-4 flex items-center justify-between gap-3 text-sm font-medium" aria-live="polite">
        {same ? "Identical. Nothing has changed." : "Different. The text was altered."}
        {!same && <Button size="sm" variant="outline" onClick={() => setText(original)}>Restore</Button>}
      </p>
    </div>
  );
}

export function Landing() {
  return (
    <>
      <section className="relative overflow-hidden bg-midnight pt-32 pb-20 md:pt-40">
        <div aria-hidden className="absolute top-[-20rem] left-1/2 h-[40rem] w-[60rem] -translate-x-1/2 rounded-full bg-violet/18 blur-[130px]" />
        <div className="shell relative">
          <p className="meta inline-block rounded-full border border-white/15 px-3 py-1 text-lavender">DOCUMENT INTELLIGENCE, REIMAGINED</p>
          <h1 className="mt-7 text-[clamp(2.5rem,6.3vw,6rem)] leading-[0.98] font-semibold">
            {HEADLINE.map((line, i) => (
              <span key={line} className="block overflow-hidden pb-[0.08em]">
                <motion.span className={i ? "block text-lavender" : "block"} initial={{ y: "105%" }} animate={{ y: 0 }}
                  transition={{ duration: 0.9, delay: i * 0.14, ease: [0.22, 1, 0.36, 1] }}>{line}</motion.span>
              </span>
            ))}
          </h1>
          <div className="mt-8 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <p className="max-w-[46ch] text-lg text-fog">Analyze writing patterns. Understand AI-detection signals. Preserve every original word.</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/analyzer">Analyze Your Document →</Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/features">Explore Features</Link></Button>
            </div>
          </div>
          <div className="mt-16"><HeroScan /></div>
        </div>
      </section>

      <section aria-label="Commitments" className="border-y border-white/10 bg-panel">
        <ul className="shell grid sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map(({ icon: Icon, title, body }) => (
            <li key={title} className="py-7 pr-6">
              <Icon size={20} className="text-lavender" aria-hidden />
              <p className="mt-3 font-medium">{title}</p>
              <p className="mt-1 text-sm text-fog">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="product" className="bg-paper py-24 text-ink md:py-32">
        <div className="shell grid items-center gap-12 lg:grid-cols-2">
          <Reveal>
            <h2 className="text-4xl font-semibold md:text-6xl">A report about your document. Never a new version of it.</h2>
            <p className="mt-6 max-w-[50ch] text-lg text-mute">
              TextPure stores the original once, fingerprints it with SHA-256 and reads from it. Before any
              download, the fingerprint, the word count and every sentence are checked again. If anything
              differs, the export is blocked.
            </p>
          </Reveal>
          <Reveal delay={0.1}><TamperDemo /></Reveal>
        </div>
        <div className="shell mt-28 grid gap-10 lg:grid-cols-[18rem_1fr]">
          <Reveal><h2 className="text-3xl font-semibold">Three steps, all visible</h2></Reveal>
          <ol className="border-t border-ink/15">
            {[["Add your document", "Upload a PDF, DOCX or TXT file, or paste text."],
              ["Watch it being read", "Each stage of the pipeline is reported as it starts. No invented percentages."],
              ["Read the evidence", "An estimate with its range, the patterns behind it and the passages concerned."]].map(([t, b], i) => (
              <li key={t} className="border-b border-ink/15">
                <Reveal delay={i * 0.08} className="grid gap-2 py-8 md:grid-cols-[4rem_1fr_1.4fr]">
                  <span className="font-display text-2xl text-violet">{i + 1}</span>
                  <h3 className="text-2xl font-medium">{t}</h3>
                  <p className="text-mute">{b}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="faq" className="bg-sheet py-24 text-ink">
        <div className="shell grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <Reveal><h2 className="text-4xl font-semibold md:text-5xl">Straight answers</h2></Reveal>
          <Accordion.Root type="single" collapsible className="border-t border-ink/15">
            {FAQ.map(([q, a]) => (
              <Accordion.Item key={q} value={q} className="border-b border-ink/15">
                <Accordion.Header>
                  <Accordion.Trigger className="group flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left text-lg font-medium">
                    {q}<Plus size={18} className="shrink-0 transition group-data-[state=open]:rotate-45" aria-hidden />
                  </Accordion.Trigger>
                </Accordion.Header>
                <Accordion.Content className="max-w-[60ch] pb-6 text-mute">{a}</Accordion.Content>
              </Accordion.Item>
            ))}
          </Accordion.Root>
        </div>
      </section>

      <section className="bg-midnight py-28">
        <Reveal className="shell flex flex-col items-start gap-8">
          <h2 className="max-w-[18ch] text-4xl font-semibold md:text-6xl">Your Words. Your Identity. Untouched.</h2>
          <Button asChild size="lg"><Link href="/analyzer">Analyze Your Document →</Link></Button>
        </Reveal>
      </section>
    </>
  );
}
