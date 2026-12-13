"use client";

import * as Accordion from "@radix-ui/react-accordion";
import { motion } from "framer-motion";
import { Fingerprint, GitCompare, ListChecks, Lock, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { sha256 } from "@/lib/utils";
import { Comparison } from "./comparison";
import sample from "./sample.json";
import type { Block } from "@/lib/types";
import { Reveal } from "./reveal";
import { Button } from "./ui/button";

const HEADLINE = ["Make Your Writing", "Sound More Natural."];

const TRUST = [
  { icon: GitCompare, title: "Every change shown", body: "Original and rewrite side by side." },
  { icon: ListChecks, title: "Facts checked", body: "Numbers, names, citations and negations are compared." },
  { icon: Fingerprint, title: "Original kept", body: "Fingerprinted on arrival and never edited." },
  { icon: Lock, title: "Automatic deletion", body: "Content is removed when its retention ends." },
];

const FAQ = [
  ["Will the result pass AI detectors?", "We can't promise that, and nobody honestly can. AI detectors are inconsistent and cannot establish authorship. TextPure improves how the writing reads."],
  ["Will the meaning stay the same?", "Each rewritten paragraph is compared for numbers, citations, names, negations and length, and the model reads both again. If a check fails, your original paragraph is kept. Subtle shifts can still slip through, so read the changes."],
  ["What if I don't want any words changed?", "Choose Strict Content Preservation. It verifies your text and describes its writing patterns without altering a character."],
  ["Is my text sent to an AI service?", "Only if you choose rewriting, and only to the model this server is configured with. The workspace tells you whether that is local or external."],
  ["Why can a downloaded file look different from mine?", "A DOCX upload keeps its styles where it can. PDF and TXT results are new files, so layout, images and tables may differ."],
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
          <p className="meta inline-block rounded-full border border-white/15 px-3 py-1 text-lavender">NATURAL WRITING STUDIO</p>
          <h1 className="mt-7 text-[clamp(2.5rem,6.3vw,6rem)] leading-[0.98] font-semibold">
            {HEADLINE.map((line, i) => (
              <span key={line} className="block overflow-hidden pb-[0.08em]">
                <motion.span className={i ? "block text-lavender" : "block"} initial={{ y: "105%" }} animate={{ y: 0 }}
                  transition={{ duration: 0.9, delay: i * 0.14, ease: [0.22, 1, 0.36, 1] }}>{line}</motion.span>
              </span>
            ))}
          </h1>
          <div className="mt-8 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <p className="max-w-[46ch] text-lg text-fog">Transform AI-assisted drafts into clear, natural writing while preserving their meaning.</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/workspace?input=text">Humanize Your Text</Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/workspace">Upload Document</Link></Button>
            </div>
          </div>
          <figure className="mt-16">
            <Comparison blocks={sample.blocks as Block[]} />
            <figcaption className="meta mt-3 text-fog">A real, unedited result from {sample.model} on a sample we wrote. Your results will differ.</figcaption>
          </figure>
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
            <h2 className="text-4xl font-semibold md:text-6xl">A new version to read. Your original, always intact.</h2>
            <p className="mt-6 max-w-[50ch] text-lg text-mute">
              TextPure stores your original once and fingerprints it with SHA-256. A rewrite is kept beside it,
              never over it, and you can download either one.
            </p>
          </Reveal>
          <Reveal delay={0.1}><TamperDemo /></Reveal>
        </div>
        <div className="shell mt-28 grid gap-10 lg:grid-cols-[18rem_1fr]">
          <Reveal><h2 className="text-3xl font-semibold">Three steps, all visible</h2></Reveal>
          <ol className="border-t border-ink/15">
            {[["Add your writing", "Upload a PDF, DOCX or TXT file, or paste text."],
              ["Choose how to process it", "Natural rewriting with a tone you pick, or strict preservation with no changes."],
              ["Compare and download", "Read the highlighted changes, then take the result as DOCX, PDF or TXT."]].map(([t, b], i) => (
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
          <h2 className="max-w-[18ch] text-4xl font-semibold md:text-6xl">Your words, made natural. Your original, kept.</h2>
          <Button asChild size="lg"><Link href="/workspace">Humanize Your Text</Link></Button>
        </Reveal>
      </section>
    </>
  );
}
