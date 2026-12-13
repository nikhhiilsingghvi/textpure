"use client";

import { motion } from "framer-motion";
import type { Estimate } from "@/lib/types";

/** Arc for the estimate, with a fainter band showing the uncertainty range. */
export function ScoreRing({ estimate, size = 168 }: { estimate: Estimate; size?: number }) {
  const { score, low, high } = estimate;
  const radius = 62;
  const known = score !== null && low !== null && high !== null;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img"
      aria-label={known ? `Estimated AI-likelihood ${score} percent, range ${low} to ${high}` : "No estimate available"}>
      <svg viewBox="0 0 160 160" className="-rotate-90">
        <circle cx="80" cy="80" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="9" />
        {known && (
          <>
            <motion.circle cx="80" cy="80" r={radius} fill="none" stroke="#8b5cff" strokeOpacity="0.28" strokeWidth="17"
              initial={{ pathLength: 0, pathOffset: low / 100 }} animate={{ pathLength: (high - low) / 100, pathOffset: low / 100 }}
              transition={{ duration: 1, delay: 0.4 }} />
            <motion.circle cx="80" cy="80" r={radius} fill="none" stroke="#8b5cff" strokeWidth="9"
              initial={{ pathLength: 0 }} animate={{ pathLength: score / 100 }} transition={{ duration: 1.1, ease: "easeOut" }} />
          </>
        )}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="font-display text-4xl font-semibold">{known ? `${score}%` : "n/a"}</span>
        <span className="meta opacity-70">{known ? `range ${low}–${high}` : "too short"}</span>
      </div>
    </div>
  );
}
