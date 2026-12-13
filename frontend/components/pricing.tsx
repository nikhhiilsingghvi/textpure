"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Plan } from "@/lib/types";
import { cn, retention } from "@/lib/utils";
import { useAuth } from "./providers";
import { PageHeader, Reveal } from "./reveal";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/field";

export function Pricing() {
  const { user } = useAuth();
  const [data, setData] = useState<{ plans: Plan[]; billing_enabled: boolean } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ plans: Plan[]; billing_enabled: boolean }>("/billing/plans").then(setData).catch((e) => setError(e.message));
  }, []);

  const go = async (path: string, body?: unknown) => {
    setError("");
    try {
      window.location.href = (await api<{ url: string }>(path, { method: "POST", body })).url;
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const action = (plan: Plan) => {
    if (!user) return <Button asChild className="w-full" variant={plan.id === "pro" ? "primary" : "outline"}><Link href="/signup">{plan.id === "free" ? "Create free account" : "Start with Free"}</Link></Button>;
    if (user.plan === plan.id) return <Button className="w-full" variant="outline" disabled>Your current plan</Button>;
    if (!data?.billing_enabled) return <Button className="w-full" variant="outline" disabled>Payments not set up</Button>;
    if (user.plan !== "free") return <Button className="w-full" variant="outline" onClick={() => go("/billing/portal")}>Manage billing</Button>;
    if (plan.id === "free") return null;
    return <Button className="w-full" onClick={() => go("/billing/checkout", { plan: plan.id })}>Upgrade to {plan.name}</Button>;
  };

  return (
    <>
      <PageHeader title="Pay for volume, not for honesty" intro="Every plan gets the same analysis, the same integrity checks and the same limitations. Plans differ in how much you analyze and how long it is kept." />
      <div className="bg-paper py-20 text-ink">
        <div className="shell">
          <div className="grid gap-px overflow-hidden rounded-xl border border-ink/15 bg-ink/15 md:grid-cols-3">
            {!data && !error && [0, 1, 2].map((i) => <div key={i} className="bg-sheet p-8"><Skeleton className="h-64" /></div>)}
            {data?.plans.map((plan, i) => (
              <Reveal key={plan.id} delay={i * 0.08} className={cn("flex flex-col p-8", plan.id === "pro" ? "bg-white shadow-[inset_0_3px_0_var(--color-violet)]" : "bg-sheet")}>
                <h2 className="text-2xl font-semibold">{plan.name}</h2>
                <p className="mt-2 min-h-12 text-sm text-mute">{plan.blurb}</p>
                <p className="font-display mt-6 text-5xl font-semibold">${plan.price_usd}<span className="text-base font-normal text-mute"> / month</span></p>
                <ul className="my-8 space-y-3 text-sm">
                  {[`${plan.monthly_analyses.toLocaleString()} analyses a month`, `Documents kept for ${retention(plan.retention_hours)}`,
                    "PDF, DOCX, TXT and pasted text", "PDF and JSON reports"].map((f) => (
                    <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-violet" aria-hidden />{f}</li>
                  ))}
                </ul>
                <div className="mt-auto">{action(plan)}</div>
              </Reveal>
            ))}
          </div>
          {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
          {data && !data.billing_enabled && <p className="meta mt-4 text-mute">Paid plans are not on sale on this server: Stripe is not configured, so nothing can be charged.</p>}
        </div>
      </div>
    </>
  );
}
