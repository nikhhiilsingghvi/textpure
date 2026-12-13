"use client";

import type { Analysis } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Renders the original text with flagged sentences highlighted. Every character is
 * output exactly once and in order; highlighting only wraps slices of it.
 * Server offsets count Unicode code points, so slice an array, not the JS string.
 */
export function MarkedText({ text, analysis, selected, onSelect, idPrefix = "s" }: {
  text: string;
  analysis: Analysis;
  selected?: number | null;
  onSelect?: (sentence: number) => void;
  idPrefix?: string;
}) {
  const chars = Array.from(text);
  const flagged = new Map(analysis.flags.map((f) => [f.sentence, f.reasons]));
  const paragraphStarts = new Map(analysis.paragraphs.map(([start], i) => [start, i]));
  const cuts = new Set<number>([0, chars.length, ...analysis.sentences.flat(), ...paragraphStarts.keys()]);
  const points = [...cuts].sort((a, b) => a - b);
  const sentenceAt = new Map(analysis.sentences.map(([start], i) => [start, i]));

  return (
    <div className="break-words whitespace-pre-wrap">
      {points.slice(0, -1).map((start, n) => {
        const slice = chars.slice(start, points[n + 1]).join("");
        const sentence = sentenceAt.get(start);
        const paragraph = paragraphStarts.get(start);
        const reasons = sentence === undefined ? undefined : flagged.get(sentence);
        const anchor = paragraph === undefined ? null : <span id={`${idPrefix}-p${paragraph}`} />;
        if (sentence === undefined) return <span key={start}>{anchor}{slice}</span>;
        return (
          <span key={start}>
            {anchor}
            {reasons && onSelect ? (
              <span id={`${idPrefix}-${sentence}`} role="button" tabIndex={0} title={reasons.join(". ")}
                aria-pressed={selected === sentence}
                onClick={() => onSelect(sentence)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(sentence))}
                className={cn("cursor-pointer rounded-sm border-b-2 border-violet/60 bg-flag/70 box-decoration-clone transition hover:bg-flag",
                  selected === sentence && "bg-violet/25")}>
                {slice}
              </span>
            ) : (
              <span id={`${idPrefix}-${sentence}`}
                className={cn(reasons && "rounded-sm bg-flag box-decoration-clone", selected === sentence && "bg-violet/25")}>{slice}</span>
            )}
          </span>
        );
      })}
    </div>
  );
}
