"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

// Opacity only: a transform here would break sticky and fixed children.
export default function Template({ children }: { children: ReactNode }) {
  return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>{children}</motion.div>;
}
