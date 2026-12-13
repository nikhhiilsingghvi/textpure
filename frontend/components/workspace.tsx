"use client";

import { motion } from "framer-motion";
import { Check, Copy, Download, FileText, Loader2, ShieldAlert, ShieldCheck, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { analyze, api, download, extract, type Stage } from "@/lib/api";
import type { DocumentDetail, Mode, TransformOptions } from "@/lib/types";
import { cn, formatBytes, formatDateTime, sha256 } from "@/lib/utils";
import { Comparison } from "./comparison";
import { useAuth } from "./providers";
import { Button } from "./ui/button";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_CHARS = 200_000;
const countWords = (t: string) => t.match(/\S+/g)?.length ?? 0;

const MODES: { id: Mode; title: string; body: string }[] = [
  { id: "natural", title: "Natural Writing Transformation", body: "Rewrites paragraphs to read less formulaically. Every change is checked and shown." },
  { id: "strict", title: "Strict Content Preservation", body: "Changes nothing. Verifies the text and reports on its writing patterns." },
];

function Card({ step, title, children, className }: { step: number; title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("rounded-xl border border-white/10 bg-panel p-5 md:p-7", className)}>
      <h2 className="mb-5 flex items-baseline gap-3 text-2xl font-semibold"><span className="meta text-lavender">{step}</span>{title}</h2>
      {children}
    </section>
  );
}

export function Workspace() {
  const { refresh } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("doc");
  const [source, setSource] = useState<"file" | "text">(params.get("input") === "text" ? "text" : "file");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ text: string; words: number } | null>(null);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("natural");
  const [tone, setTone] = useState("preserve");
  const [model, setModel] = useState("");
  const [options, setOptions] = useState<TransformOptions | null>(null);
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [upload, setUpload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [browserMatch, setBrowserMatch] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const latestFile = useRef<File | null>(null);

  useEffect(() => {
    api<TransformOptions>("/transform/options")
      .then((o) => {
        setOptions(o);
        if (!o.available) setMode("strict");
      })
      .catch((e) => setError(e.message));
  }, []);

  // Reopen a saved document from ?doc=. The ref remembers which ID is already on screen.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!requested) {
      handled.current = null;
      return;
    }
    if (requested === handled.current) return;
    handled.current = requested;
    setError("");
    api<DocumentDetail>(`/documents/${encodeURIComponent(requested)}`)
      .then((d) => {
        setDoc(d);
        setBrowserMatch(null);
      })
      .catch((e) => setError(e.message));
  }, [requested]);

  function reset() {
    setDoc(null);
    setStage(null);
    setBrowserMatch(null);
    setError("");
    if (requested) router.replace("/workspace", { scroll: false });
  }

  const removeFile = () => {
    reset();
    latestFile.current = null;
    setFile(null);
    setPreview(null);
    if (input.current) input.current.value = "";
  };

  const chooseFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    setError("");
    if (!/\.(pdf|docx|txt)$/i.test(chosen.name)) return setError("Choose a PDF, DOCX or TXT file.");
    if (chosen.size > MAX_BYTES) return setError("Files are limited to 10 MB.");
    removeFile();
    latestFile.current = chosen;
    setFile(chosen);
    try {
      const read = await extract(chosen);
      if (latestFile.current === chosen) setPreview(read);
    } catch (e) {
      if (latestFile.current === chosen) setError((e as Error).message);
    }
  };

  const run = async () => {
    const payload: { file: File } | { text: string } | null =
      source === "file" ? (file ? { file } : null) : text.trim() ? { text } : null;
    if (!payload) return setError(source === "file" ? "Choose a file first." : "Paste some text first.");
    reset();
    setBusy(true);
    setUpload(0);
    try {
      // Fingerprint in the browser before sending, to compare with the server's afterwards.
      const local = await sha256("file" in payload ? await payload.file.arrayBuffer() : payload.text);
      const result = await analyze(payload, { mode, tone, model }, setUpload, setStage);
      handled.current = result.id;
      setDoc(result);
      const remote = "file" in payload ? result.integrity?.file_sha256 : result.integrity?.text_sha256;
      setBrowserMatch(local ? local === remote : null);
      router.replace(`/workspace?doc=${result.id}`, { scroll: false });
      refresh();
      requestAnimationFrame(() => output.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const words = source === "text" ? countWords(text) : preview?.words ?? 0;
  const ready = source === "file" ? !!file : !!text.trim();

  return (
    <div className="shell pt-28 pb-24">
      <h1 className="text-4xl font-semibold md:text-5xl">Workspace</h1>
      <p className="mt-2 text-fog">Add your writing, choose how to process it, then compare and download.</p>

      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card step={1} title="Input">
          <div className="mb-4 flex max-w-xs gap-1 rounded-md bg-white/6 p-1 text-sm">
            {(["file", "text"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={source === m} disabled={busy} onClick={() => { setSource(m); reset(); }}
                className={cn("flex-1 cursor-pointer rounded py-2 text-fog transition", source === m && "bg-paper text-ink")}>
                {m === "file" ? "Upload file" : "Paste text"}
              </button>
            ))}
          </div>

          {source === "text" ? (
            <>
              <label htmlFor="paste" className="sr-only">Your text</label>
              <textarea id="paste" value={text} maxLength={MAX_CHARS} disabled={busy} onChange={(e) => { setText(e.target.value); if (doc) reset(); }}
                placeholder="Paste or type your text." className="h-72 w-full resize-y rounded-lg bg-sheet p-5 leading-7 text-ink" />
            </>
          ) : !file ? (
            <label
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) chooseFile(e.dataTransfer.files[0]); }}
              className={cn("flex h-72 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-white/25 px-4 text-center transition hover:border-lavender focus-within:border-lavender",
                dragging && "border-lavender bg-violet/15")}>
              <Upload aria-hidden size={26} className="text-lavender" />
              <span className="font-medium">Drop a document here</span>
              <span className="text-sm text-fog">or click to browse. PDF, DOCX, TXT up to 10 MB.</span>
              <input ref={input} type="file" accept=".pdf,.docx,.txt" className="sr-only" onChange={(e) => chooseFile(e.target.files?.[0])} />
            </label>
          ) : (
            <>
              <div className="mb-3 flex items-center gap-3 rounded-md bg-white/6 p-3">
                <FileText size={18} aria-hidden className="shrink-0 text-lavender" />
                <p className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>{file.name}</p>
                <span className="meta text-fog">{formatBytes(file.size)}</span>
                <button type="button" aria-label="Remove file" disabled={busy} className="cursor-pointer text-fog hover:text-paper" onClick={removeFile}><X size={16} /></button>
              </div>
              <div tabIndex={0} aria-label="Document preview" className="h-56 overflow-y-auto rounded-lg bg-sheet p-5 text-sm leading-7 whitespace-pre-wrap text-ink">
                {preview ? preview.text || "No readable text found. Scanned pages need OCR first." : error ? "No preview." : "Reading the file…"}
              </div>
            </>
          )}
          <p className="meta mt-3 text-fog">{words.toLocaleString()} words</p>
        </Card>

        <Card step={2} title="Process">
          <fieldset disabled={busy} className="space-y-2">
            <legend className="sr-only">Processing mode</legend>
            {MODES.map((m) => {
              const off = m.id === "natural" && options?.available === false;
              return (
                <label key={m.id} className={cn("block cursor-pointer rounded-lg border p-4 transition focus-within:border-lavender",
                  mode === m.id ? "border-violet bg-violet/15" : "border-white/15", off && "cursor-not-allowed opacity-50")}>
                  <input type="radio" name="mode" className="sr-only" checked={mode === m.id} disabled={off} onChange={() => { setMode(m.id); reset(); }} />
                  <span className="block font-medium">{m.title}</span>
                  <span className="mt-1 block text-sm text-fog">{m.body}</span>
                </label>
              );
            })}
          </fieldset>

          {mode === "natural" && options?.available && (
            <div className="mt-4 space-y-3 text-sm">
              <label className="block">Tone
                <select value={tone} disabled={busy} onChange={(e) => setTone(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-white/20 bg-midnight px-3">
                  {options.tones.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              {options.models.length > 1 && (
                <label className="block">Model
                  <select value={model || options.models[0]} disabled={busy} onChange={(e) => setModel(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-white/20 bg-midnight px-3">
                    {options.models.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </label>
              )}
              <p className="text-xs text-fog">
                {options.local ? "Rewriting uses a model running on the same machine as this server."
                  : "Rewriting sends your text to the external model service this server is configured with."}
                {" "}Limit {options.max_chars.toLocaleString()} characters.
              </p>
            </div>
          )}
          {options?.available === false && <p className="mt-3 text-sm text-fog">Rewriting is off: no language model is reachable from this server.</p>}

          <Button className="mt-5 w-full" size="lg" onClick={run} disabled={busy || !ready || !options}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Working</> : mode === "natural" ? "Humanize text" : "Verify text"}
          </Button>
          {busy && (
            <p aria-live="polite" className="mt-3 text-sm text-lavender">
              {source === "file" && upload < 1 ? `Uploading ${Math.round(upload * 100)}%` : stage?.label ?? "Starting"}
            </p>
          )}
          {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
          <p className="mt-4 text-xs text-fog">Your original is stored unchanged. <Link href="/privacy" className="underline">How it is handled</Link>.</p>
        </Card>
      </div>

      <div ref={output} className="mt-5">
        {doc?.analysis && !busy ? (
          <Output key={doc.id} doc={doc} browserMatch={browserMatch} />
        ) : (
          <Card step={3} title="Output">
            <p className="text-sm text-fog">{doc?.content_deleted ? "This document's content was deleted when its retention period ended."
              : "The comparison, checks and downloads appear here."}</p>
          </Card>
        )}
      </div>
    </div>
  );
}

function Output({ doc, browserMatch }: { doc: DocumentDetail; browserMatch: boolean | null }) {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const [marks, setMarks] = useState(true);
  const analysis = doc.analysis!;
  const integrity = doc.integrity!;
  const changes = analysis.transform;
  const rewritten = changes?.mode === "natural";
  const preserved = integrity.status === "preserved";
  const result = rewritten ? changes.output! : doc.text!;
  const version = rewritten ? "output" : "original";

  const get = (path: string) => {
    setMessage("");
    download(`/documents/${doc.id}${path}`).catch((e) => setMessage(e.message));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result);
      setMessage("Text copied.");
    } catch {
      setMessage("Your browser blocked the clipboard.");
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      <Card step={3} title="Output">
        {rewritten ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p>{changes.counts!.rewritten} of {changes.blocks!.length} paragraphs rewritten
                {changes.counts!.reverted > 0 && `, ${changes.counts!.reverted} kept original after a failed check`}
                {changes.counts!.kept > 0 && `, ${changes.counts!.kept} left alone`}.
                <span className="meta ml-2 text-fog">{changes.model}</span>
              </p>
              <label className="flex items-center gap-2"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} className="accent-violet" /> Highlight changes</label>
            </div>
            <Comparison blocks={changes.blocks!} marks={marks} />
          </>
        ) : (
          <>
            <p className="mb-3 text-sm">Nothing was changed. This is the exact extracted text.</p>
            <article className="max-h-[32rem] overflow-y-auto rounded-xl bg-sheet p-6 leading-7 break-words whitespace-pre-wrap text-ink md:p-10">{doc.text}</article>
          </>
        )}

        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          {rewritten ? (
            <div>
              <h3 className="text-lg font-medium">Meaning preservation checklist</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {changes.checks!.map((c) => (
                  <li key={c.id} className="flex gap-2">
                    <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-ok" />
                    <span>{c.label}{c.rejected > 0 && <span className="text-fog"> (rejected a rewrite in {c.rejected} paragraph{c.rejected > 1 && "s"})</span>}</span>
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-violet" /> I have read the changes and the meaning is right</label>
              <p className="mt-2 text-xs text-fog">These checks apply to the text shown. They compare surface facts and ask the model again, so a subtle change of meaning can still slip through.</p>
            </div>
          ) : (
            <div>
              <h3 className="text-lg font-medium">Writing patterns</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {analysis.signals.map((s) => <li key={s.id} className="flex justify-between gap-4"><span>{s.label}</span><span className="meta text-right text-fog">{s.value}</span></li>)}
              </ul>
              <p className="mt-2 text-xs text-fog">Descriptive measurements only. They say nothing certain about who wrote the text.</p>
            </div>
          )}

          <div>
            <div className={cn("flex items-start gap-3", preserved ? "text-ok" : "text-bad")}>
              {preserved ? <ShieldCheck aria-hidden /> : <ShieldAlert aria-hidden />}
              <div className="min-w-0">
                <p className="font-medium">{preserved ? "Original preserved" : "Integrity check failed"}</p>
                <details className="mt-1 text-sm text-fog">
                  <summary className="cursor-pointer">{integrity.checks.filter((c) => c.passed).length} of {integrity.checks.length} checks passed</summary>
                  <ul className="mt-2 space-y-1">
                    {integrity.checks.map((c) => <li key={c.id}>{c.passed ? "✓" : "✗"} {c.label}</li>)}
                    {browserMatch !== null && <li>{browserMatch ? "✓ Your browser computed the same fingerprint" : "✗ Your browser computed a different fingerprint"}</li>}
                  </ul>
                  <p className="meta mt-2 break-all">text sha256 {integrity.text_sha256}</p>
                </details>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm text-fog"><Download size={15} aria-hidden className="mr-1 inline" />Download</span>
              {["docx", "pdf", "txt"].map((f) => <Button key={f} size="sm" variant="light" onClick={() => get(`/export?format=${f}&version=${version}`)}>{f.toUpperCase()}</Button>)}
              <Button size="sm" variant="outline" onClick={copy}><Copy size={15} /> Copy text</Button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => get("/original")}>Original file</Button>
              <Button size="sm" variant="ghost" onClick={() => get("/report?format=pdf")}>Report on original</Button>
            </div>
            {rewritten && <p className="mt-2 text-xs text-fog">A DOCX upload keeps its styles where possible; bold or italic inside a rewritten paragraph is not kept. PDF and TXT uploads are laid out afresh.</p>}
            <p role="status" className="mt-2 text-sm text-lavender">{message}</p>
          </div>
        </div>
        <p className="mt-6 text-xs text-fog">
          Deleted automatically on {formatDateTime(doc.expires_at)}.
          {!user && <> <Link href="/signup" className="underline">Create an account</Link> to keep your history.</>}
        </p>
      </Card>
    </motion.div>
  );
}
