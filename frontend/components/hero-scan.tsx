"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Analysis } from "@/lib/types";
import { sha256 } from "@/lib/utils";
import { MarkedText } from "./marked-text";
import { Skeleton } from "./ui/field";

type Sample = { text: string; sha256: string; analysis: Analysis };

/** Real engine output for a fixed sample, replayed as scan then report. */
export function HeroScan() {
  const [sample, setSample] = useState<Sample | null>(null);
  const [failed, setFailed] = useState(false);
  const [localHash, setLocalHash] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const still = useReducedMotion();

  useEffect(() => {
    api<Sample>("/sample")
      .then((s) => {
        setSample(s);
        sha256(s.text).then(setLocalHash);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    if (!sample) return;
    if (still) return setDone(true);
    const timer = setTimeout(() => setDone((d) => !d), done ? 8000 : 4200);
    return () => clearTimeout(timer);
  }, [sample, done, still]);

  if (failed) return <p className="rounded-xl border border-white/15 p-8 text-fog">The live preview needs the API server. Start it and reload.</p>;
  if (!sample) return <Skeleton className="h-[30rem] w-full" />;

  const { analysis } = sample;
  const estimate = analysis.estimate;
  return (
    <figure className="relative">
      <motion.div initial={{ opacity: 0, y: 40, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{ duration: 0.9, delay: 0.3, ease: [0.22, 1, 0.36, 1] }} style={{ transformPerspective: 1200 }}
        className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl bg-sheet text-ink shadow-[0_40px_120px_-40px_rgb(116_66_245/0.55)] md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="relative overflow-hidden p-6 md:p-9">
          {!done && <div aria-hidden className="scan-beam pointer-events-none absolute inset-x-0 top-0 h-28" />}
          <p className="meta mb-4 text-mute">sample.txt, {sample.text.split(/\s+/).length} words</p>
          <div className="max-w-[62ch] text-[0.95rem] leading-7">
            <MarkedText idPrefix="hero" text={sample.text}
              analysis={done ? analysis : { ...analysis, flags: [] }} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-5 border-t border-ink/10 p-6 md:border-t-0 md:border-l">
          <div>
            <p className="text-sm font-medium">{done ? "Analysis complete" : "Scanning"}</p>
            <div className="mt-2 h-0.5 overflow-hidden bg-ink/10">
              <motion.div key={String(done)} className="h-full bg-violet" initial={{ width: done ? "100%" : "0%" }}
                animate={{ width: "100%" }} transition={{ duration: done ? 0 : 4.2, ease: "linear" }} />
            </div>
          </div>
          <AnimatePresence mode="wait">
            {done ? (
              <motion.div key="result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <p className="font-display text-5xl font-semibold">{estimate.score}%</p>
                <p className="meta text-mute">AI-likelihood, range {estimate.low}–{estimate.high}, {estimate.confidence} confidence</p>
                <ul className="mt-4 space-y-2">
                  {analysis.signals.slice(0, 4).map((s, i) => (
                    <li key={s.id} className="text-xs">
                      <span>{s.label}</span>
                      <span className="mt-1 block h-1 bg-ink/8">
                        <motion.span className="block h-full bg-violet/70" initial={{ width: 0 }}
                          animate={{ width: `${s.score}%` }} transition={{ delay: i * 0.1, duration: 0.7 }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            ) : (
              <motion.div key="scan" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
                <Skeleton className="h-11 w-28" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-4/5" /><Skeleton className="h-3 w-full" />
              </motion.div>
            )}
          </AnimatePresence>
          <div className="mt-auto border-t border-ink/10 pt-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              {done ? <ShieldCheck size={17} className="text-violet" /> : <Check size={17} className="opacity-30" />}
              {localHash === sample.sha256 ? "Fingerprint unchanged" : "Fingerprint recorded"}
            </p>
            <p className="meta mt-1 truncate text-mute" title={sample.sha256}>sha256 {sample.sha256}</p>
          </div>
        </div>
      </motion.div>
      <figcaption className="meta mt-3 text-fog">A sample document, analyzed by the same engine you will use.</figcaption>
    </figure>
  );
}
