"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** Dark opening band shared by the inner marketing pages. */
export function PageHeader({ title, intro }: { title: string; intro: string }) {
  return (
    <header className="bg-midnight pt-36 pb-16">
      <div className="shell">
        <h1 className="max-w-[16ch] text-5xl font-semibold md:text-7xl">{title}</h1>
        <p className="mt-5 max-w-[54ch] text-lg text-fog">{intro}</p>
      </div>
    </header>
  );
}
