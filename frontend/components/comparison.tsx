"use client";

import type { Block } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One side of a paragraph. Deletions show only on the original, insertions only on the rewrite. */
function Side({ ops, hide, marks }: { ops: Block["ops"]; hide: "insert" | "delete"; marks: boolean }) {
  return (
    <p className="break-words whitespace-pre-wrap">
      {ops.filter(([tag]) => tag !== hide).map(([tag, text], i) =>
        !marks || tag === "equal" ? <span key={i}>{text}</span>
          : tag === "delete" ? <del key={i} className="rounded-sm bg-red-500/10 text-red-800 decoration-red-500/70">{text}</del>
            : <ins key={i} className="rounded-sm bg-flag decoration-violet/60 underline-offset-4">{text}</ins>)}
    </p>
  );
}

/** Original and rewrite, paragraph by paragraph, so each pair lines up. */
export function Comparison({ blocks, marks = true }: { blocks: Block[]; marks?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl bg-sheet text-[0.95rem] leading-7 text-ink">
      <div aria-hidden className="hidden grid-cols-2 border-b border-ink/10 text-sm font-medium md:grid">
        <p className="px-6 py-3">Original</p>
        <p className="border-l border-ink/10 px-6 py-3">Rewritten</p>
      </div>
      {blocks.map((block, i) => (
        <div key={i} className="grid border-b border-ink/10 last:border-0 md:grid-cols-2">
          <div className="px-6 py-4">
            <p className="meta mb-1 text-mute md:sr-only">Original</p>
            <Side ops={block.ops} hide="insert" marks={marks} />
          </div>
          <div className={cn("border-t border-ink/10 px-6 py-4 md:border-t-0 md:border-l", block.status !== "rewritten" && "bg-ink/[0.025]")}>
            <p className="meta mb-1 text-mute md:sr-only">Rewritten</p>
            <Side ops={block.ops} hide="delete" marks={marks} />
            {block.status !== "rewritten" && <p className="meta mt-2 text-mute">{block.note ?? "No change suggested"}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
