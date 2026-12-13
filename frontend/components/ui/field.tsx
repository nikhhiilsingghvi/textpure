import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Field({ label, hint, className, id, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn("h-11 w-full rounded-md border border-ink/15 bg-white px-3.5 text-ink transition focus:border-violet")} {...props} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-mute">{hint}</p>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-md", className)} />;
}
