"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Download, FileText, Loader2, ShieldAlert, ShieldCheck, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { analyze, api, download, type Stage } from "@/lib/api";
import type { DocumentDetail } from "@/lib/types";
import { cn, formatBytes, formatDateTime, sha256 } from "@/lib/utils";
import { MarkedText } from "./marked-text";
import { useAuth } from "./providers";
import { ScoreRing } from "./score-ring";
import { Button } from "./ui/button";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_CHARS = 200_000;
type Pane = "input" | "document" | "report";
const countWords = (t: string) => t.match(/\S+/g)?.length ?? 0;

export function Analyzer() {
  const { refresh } = useAuth();
  const router = useRouter();
  const requested = useSearchParams().get("doc");
  const [mode, setMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [upload, setUpload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [pane, setPane] = useState<Pane>("input");
  const [filePreview, setFilePreview] = useState("");
  const [browserMatch, setBrowserMatch] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Reopen a saved analysis from ?doc=. The ref remembers which ID is already handled, so
  // clearing the report cannot reload it while the URL is still being updated.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!requested) {
      handled.current = null;
      return;
    }
    if (requested === handled.current) return;
    handled.current = requested;
    setLoading(true);
    setError("");
    api<DocumentDetail>(`/documents/${encodeURIComponent(requested)}`)
      .then((d) => {
        setDoc(d);
        setBrowserMatch(null);
        setSelected(null);
        setPane("report");
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [requested]);

  const chooseFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    setError("");
    if (!/\.(pdf|docx|txt)$/i.test(chosen.name)) return setError("Choose a PDF, DOCX or TXT file.");
    if (chosen.size > MAX_BYTES) return setError("Files are limited to 10 MB.");
    reset();
    setFile(chosen);
    setFilePreview(/\.txt$/i.test(chosen.name) ? await chosen.text() : "");
  };

  function reset() {
    setDoc(null);
    setStages([]);
    setSelected(null);
    setBrowserMatch(null);
    setError("");
    if (requested) router.replace("/analyzer", { scroll: false });
  }

  const startOver = () => {
    reset();
    setFile(null);
    setText("");
    setFilePreview("");
    setPane("input");
    if (input.current) input.current.value = "";
  };

  const run = async () => {
    const source: { file: File } | { text: string } | null =
      mode === "file" ? (file ? { file } : null) : text.trim() ? { text } : null;
    if (!source) return setError(mode === "file" ? "Choose a file first." : "Paste some text first.");
    reset();
    setBusy(true);
    setUpload(0);
    setPane("document");
    try {
      // Fingerprint in the browser before sending, to compare with the server's afterwards.
      const local = await sha256("file" in source ? await source.file.arrayBuffer() : source.text);
      const result = await analyze(source, setUpload, (s) => setStages((all) => [...all, s]));
      handled.current = result.id;
      setDoc(result);
      const remote = "file" in source ? result.integrity?.file_sha256 : result.integrity?.text_sha256;
      setBrowserMatch(local ? local === remote : null);
      setPane("report");
      router.replace(`/analyzer?doc=${result.id}`, { scroll: false });
      refresh();
    } catch (e) {
      setError((e as Error).message);
      setPane("input");
    } finally {
      setBusy(false);
    }
  };

  const jumpTo = (sentence: number) => {
    setSelected(sentence);
    setPane("document");
    requestAnimationFrame(() => document.getElementById(`s-${sentence}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };

  const preview = doc?.text ?? (mode === "text" ? text : filePreview);
  const analysis = doc?.analysis;
  const reasons = analysis?.flags.find((f) => f.sentence === selected)?.reasons;

  return (
    <div className="flex min-h-screen flex-col pt-16 lg:h-screen">
      <h1 className="sr-only">Document analyzer</h1>
      <div role="tablist" aria-label="Analyzer panels" className="grid grid-cols-3 border-y border-white/10 lg:hidden">
        {(["input", "document", "report"] as Pane[]).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pane === p} onClick={() => setPane(p)}
            className={cn("cursor-pointer border-b-2 border-transparent py-3 text-sm capitalize text-fog", pane === p && "border-violet text-paper")}>{p}</button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[18rem_minmax(0,1fr)_22rem] lg:border-t lg:border-white/10">
        {/* Input */}
        <section aria-label="Input" className={cn("overflow-y-auto p-5 lg:block lg:border-r lg:border-white/10", pane !== "input" && "hidden")}>
          <div className="mb-4 flex gap-1 rounded-md bg-white/6 p-1 text-sm">
            {(["file", "text"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); reset(); }}
                className={cn("flex-1 cursor-pointer rounded py-2 text-fog transition", mode === m && "bg-paper text-ink")}>
                {m === "file" ? "Upload file" : "Paste text"}
              </button>
            ))}
          </div>

          {mode === "file" ? (
            <>
              <label
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); chooseFile(e.dataTransfer.files[0]); }}
                className={cn("flex cursor-pointer flex-col items-center gap-3 rounded-lg border border-dashed border-white/25 px-4 py-10 text-center transition hover:border-lavender focus-within:border-lavender",
                  dragging && "border-lavender bg-violet/15")}>
                <Upload aria-hidden size={22} className="text-lavender" />
                <span className="font-medium">Drop a document here</span>
                <span className="text-sm text-fog">or click to browse</span>
                <input ref={input} type="file" accept=".pdf,.docx,.txt" className="sr-only" onChange={(e) => chooseFile(e.target.files?.[0])} />
              </label>
              <p className="meta mt-3 text-fog">PDF, DOCX, TXT. Up to 10 MB.</p>
              {file && (
                <div className="mt-4 flex items-start gap-3 rounded-md bg-white/6 p-3">
                  <FileText size={18} aria-hidden className="mt-0.5 shrink-0 text-lavender" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={file.name}>{file.name}</p>
                    <p className="meta text-fog">{formatBytes(file.size)}</p>
                  </div>
                  <button type="button" aria-label="Remove file" className="cursor-pointer text-fog hover:text-paper" onClick={startOver}><X size={16} /></button>
                </div>
              )}
            </>
          ) : (
            <>
              <label htmlFor="paste" className="sr-only">Text to analyze</label>
              <textarea id="paste" value={text} maxLength={MAX_CHARS} onChange={(e) => { setText(e.target.value); if (doc) reset(); }}
                placeholder="Paste or type your text." className="h-64 w-full resize-y rounded-lg border border-white/20 bg-white/5 p-3 text-sm leading-6 lg:h-80" />
              <p className="meta mt-2 text-fog">{countWords(text).toLocaleString()} words. Estimates need at least 80.</p>
            </>
          )}

          <Button className="mt-5 w-full" size="lg" onClick={run} disabled={busy || (mode === "file" ? !file : !text.trim())}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Analyzing</> : "Analyze"}
          </Button>
          {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
          <p className="mt-5 text-xs text-fog">Your text is only read, never rewritten. <Link href="/privacy" className="underline">How it is stored</Link>.</p>
        </section>

        {/* Document */}
        <section aria-label="Document" className={cn("flex min-h-0 flex-col bg-panel lg:flex", pane !== "document" && "hidden")}>
          <div className="meta flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-white/10 px-5 py-3 text-fog">
            <span className="max-w-60 truncate text-paper">{doc?.title ?? (mode === "file" ? file?.name ?? "No document" : "Pasted text")}</span>
            <span>{(doc?.words ?? countWords(preview)).toLocaleString()} words</span>
            <span>{(doc?.characters ?? Array.from(preview).length).toLocaleString()} characters</span>
            {analysis && doc?.text && analysis.paragraphs.length > 1 && (
              <label className="ml-auto flex items-center gap-2">Paragraph
                <select className="rounded border border-white/20 bg-midnight px-2 py-1 text-paper" defaultValue="0"
                  onChange={(e) => document.getElementById(`s-p${e.target.value}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}>
                  {analysis.paragraphs.map((_, i) => <option key={i} value={i}>{i + 1} of {analysis.paragraphs.length}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="min-h-[55vh] flex-1 overflow-y-auto p-3 sm:p-8">
            <AnimatePresence mode="wait">
              {busy ? (
                <motion.div key="progress" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="relative mx-auto max-w-md overflow-hidden rounded-lg bg-sheet p-7 text-ink" aria-live="polite">
                  <div aria-hidden className="scan-beam pointer-events-none absolute inset-x-0 top-0 h-24" />
                  <h2 className="text-2xl font-semibold">Reading your document</h2>
                  {mode === "file" && upload < 1 ? (
                    <div className="mt-5">
                      <p className="text-sm">Uploading {Math.round(upload * 100)}%</p>
                      <div className="mt-2 h-1 bg-ink/10"><div className="h-full bg-violet transition-all" style={{ width: `${upload * 100}%` }} /></div>
                    </div>
                  ) : null}
                  <ol className="mt-5 space-y-3 text-sm">
                    {stages.map((s, i) => (
                      <motion.li key={s.stage} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3">
                        {i === stages.length - 1 ? <Loader2 size={15} className="animate-spin text-violet" /> : <Check size={15} className="text-violet" />}
                        {s.label}
                      </motion.li>
                    ))}
                  </ol>
                </motion.div>
              ) : loading ? (
                <motion.div key="loading" className="mx-auto max-w-2xl space-y-3">
                  {Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton h-4 rounded" style={{ width: `${95 - (i % 3) * 14}%` }} />)}
                </motion.div>
              ) : preview ? (
                <motion.article key={doc?.id ?? "preview"} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  className="mx-auto max-w-[46rem] rounded-sm bg-sheet px-5 py-8 text-[0.95rem] leading-8 text-ink shadow-2xl sm:px-12">
                  {analysis && doc?.text ? (
                    <MarkedText text={doc.text} analysis={analysis} selected={selected} onSelect={setSelected} />
                  ) : <div className="break-words whitespace-pre-wrap">{preview}</div>}
                </motion.article>
              ) : (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid h-full min-h-64 place-content-center text-center">
                  <p className="font-display text-2xl">{doc?.content_deleted ? "This document's content was deleted" : file && mode === "file" ? "Ready to read your file" : "Your document appears here"}</p>
                  <p className="mt-2 max-w-sm text-sm text-fog">
                    {doc?.content_deleted ? "Its retention period ended. Only the summary remains."
                      : file && mode === "file" ? "The preview shows after the server extracts the text." : "Upload a file or paste text to begin."}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <AnimatePresence>
            {reasons && !busy && (
              <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
                className="flex items-start gap-4 border-t border-white/10 bg-midnight px-5 py-4 text-sm">
                <div className="flex-1">
                  <p className="font-medium">Why this sentence was flagged</p>
                  <ul className="mt-1 text-fog">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
                <button type="button" aria-label="Close explanation" className="cursor-pointer" onClick={() => setSelected(null)}><X size={16} /></button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Report */}
        <section aria-label="Analysis report" className={cn("overflow-y-auto lg:block lg:border-l lg:border-white/10", pane !== "report" && "hidden")}>
          {doc && analysis && !busy ? (
            <Report key={doc.id} doc={doc} browserMatch={browserMatch} onJump={jumpTo} onReset={startOver} />
          ) : (
            <div className="p-6 text-sm text-fog">
              <p className="font-display text-xl text-paper">No report yet</p>
              <p className="mt-2">After analysis you will see the estimate and its range, each writing signal, and the integrity checks.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <div className="border-b border-white/10 p-5"><h2 className="mb-3 text-lg font-medium">{title}</h2>{children}</div>;
}

function Report({ doc, browserMatch, onJump, onReset }: {
  doc: DocumentDetail; browserMatch: boolean | null; onJump: (sentence: number) => void; onReset: () => void;
}) {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const analysis = doc.analysis!;
  const integrity = doc.integrity!;
  const { estimate } = analysis;
  const preserved = integrity.status === "preserved";
  const longest = Math.max(1, ...analysis.sentence_lengths);
  const flagged = new Set(analysis.flags.map((f) => f.sentence));

  const get = (path: string) => {
    setMessage("");
    download(`/documents/${doc.id}${path}`).catch((e) => setMessage(e.message));
  };
  const copy = async () => {
    const lines = [
      `TextPure summary: ${doc.title}`,
      `${doc.words} words, ${doc.sentences} sentences`,
      estimate.score === null ? estimate.reason
        : `Estimated AI-likelihood ${estimate.score}% (range ${estimate.low}-${estimate.high}%), ${estimate.confidence} confidence. Experimental, not proof of authorship.`,
      preserved ? "Original content preserved." : "Integrity check failed.",
      `Text SHA-256: ${integrity.text_sha256}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setMessage("Summary copied.");
    } catch {
      setMessage("Your browser blocked the clipboard.");
    }
  };

  return (
    <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}>
      <div className="flex flex-col items-center border-b border-white/10 p-6 text-center">
        <ScoreRing estimate={estimate} />
        <p className="mt-3 font-medium">Estimated AI-likelihood</p>
        <p className="meta mt-1 text-lavender">{estimate.score === null ? "No estimate" : `${estimate.confidence} confidence`}</p>
        <p className="mt-2 text-xs text-fog">{estimate.reason}</p>
      </div>

      <div className={cn("flex items-start gap-3 border-b border-white/10 p-5", preserved ? "text-ok" : "text-bad")}>
        {preserved ? <ShieldCheck aria-hidden /> : <ShieldAlert aria-hidden />}
        <div className="min-w-0">
          <p className="font-medium">{preserved ? "Original Content Preserved" : "Integrity check failed"}</p>
          <details className="mt-1 text-sm text-fog">
            <summary className="cursor-pointer">{integrity.checks.filter((c) => c.passed).length} of {integrity.checks.length} checks passed</summary>
            <ul className="mt-2 space-y-1">
              {integrity.checks.map((c) => <li key={c.id}>{c.passed ? "✓" : "✗"} {c.label}</li>)}
              {browserMatch !== null && <li>{browserMatch ? "✓ Your browser computed the same fingerprint" : "✗ Your browser computed a different fingerprint"}</li>}
            </ul>
            <p className="meta mt-2 break-all">text sha256 {integrity.text_sha256}</p>
            {integrity.file_sha256 && <p className="meta mt-1 break-all">file sha256 {integrity.file_sha256}</p>}
          </details>
        </div>
      </div>

      <Block title="Writing patterns">
        <ul className="space-y-4">
          {analysis.signals.map((s, i) => (
            <li key={s.id}>
              <details>
                <summary className="cursor-pointer list-none">
                  <span className="flex justify-between gap-3 text-sm"><span>{s.label}</span><span className="meta text-fog">{s.score}/100</span></span>
                  <span className="mt-1.5 block h-1 bg-white/10">
                    <motion.span className="block h-full bg-violet" initial={{ width: 0 }} animate={{ width: `${s.score}%` }} transition={{ delay: 0.2 + i * 0.08, duration: 0.7 }} />
                  </span>
                  <span className="meta mt-1 block text-fog">{s.value}</span>
                </summary>
                <p className="mt-2 text-xs text-fog">{s.explanation}</p>
              </details>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Sentence rhythm">
        <div className="flex h-20 items-end gap-px overflow-x-auto">
          {analysis.sentence_lengths.slice(0, 300).map((n, i) => (
            <button key={i} type="button" onClick={() => onJump(i)} aria-label={`Sentence ${i + 1}, ${n} words`} title={`Sentence ${i + 1}: ${n} words`}
              className={cn("min-w-1 flex-1 cursor-pointer rounded-t-sm hover:bg-paper", flagged.has(i) ? "bg-violet" : "bg-white/25")}
              style={{ height: `${Math.max(6, (n / longest) * 100)}%` }} />
          ))}
        </div>
        <p className="mt-2 text-xs text-fog">Each bar is a sentence. Violet ones are flagged.</p>
      </Block>

      <Block title={`Flagged passages (${analysis.flags.length})`}>
        {analysis.flags.length === 0 ? <p className="text-sm text-fog">No sentence matched a flagging rule.</p> : (
          <ul className="space-y-2">
            {analysis.flags.slice(0, 25).map((f) => (
              <li key={f.sentence}>
                <button type="button" onClick={() => onJump(f.sentence)} className="w-full cursor-pointer rounded-md bg-white/5 p-3 text-left text-sm transition hover:bg-white/10">
                  <span className="line-clamp-2">{Array.from(doc.text ?? "").slice(...analysis.sentences[f.sentence]).join("")}</span>
                  <span className="mt-1 block text-xs text-lavender">{f.reasons.join(". ")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {analysis.flags.length > 25 && <p className="mt-2 text-xs text-fog">{analysis.flags.length - 25} more are highlighted in the document.</p>}
      </Block>

      <Block title="Limitations">
        <ul className="list-disc space-y-1.5 pl-4 text-xs text-fog">{analysis.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      </Block>

      <div className="space-y-2 p-5">
        <Button className="w-full" variant="light" onClick={() => get("/original")}><Download size={16} /> Download original document</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => get("/report?format=pdf")}>Report PDF</Button>
          <Button variant="outline" onClick={() => get("/report?format=json")}>Report JSON</Button>
        </div>
        <Button className="w-full" variant="outline" onClick={copy}><Copy size={16} /> Copy analysis summary</Button>
        <div className="flex items-center gap-2 pt-2 text-sm text-fog">
          <span className="mr-auto">Text copy as</span>
          {["txt", "docx", "pdf"].map((f) => <Button key={f} size="sm" variant="ghost" onClick={() => get(`/export?format=${f}`)}>{f.toUpperCase()}</Button>)}
        </div>
        <p className="text-xs text-fog">The original download is your exact file. DOCX and PDF text copies are new files, so their formatting can differ from your source even though the extracted text is the same.</p>
        <p role="status" className="text-sm text-lavender">{message}</p>
        <Button className="w-full" onClick={onReset}>Analyze another document</Button>
        <p className="text-center text-xs text-fog">
          Deleted automatically on {formatDateTime(doc.expires_at)}.
          {!user && <> <Link href="/signup" className="underline">Create an account</Link> to keep your history.</>}
        </p>
      </div>
    </motion.div>
  );
}
