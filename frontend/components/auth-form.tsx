"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { useAuth } from "./providers";
import { Button } from "./ui/button";
import { Field } from "./ui/field";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { setUser } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const wanted = params.get("next") ?? "";
  // Only ever redirect within this site.
  const next = /^\/(?![/\\])/.test(wanted) ? wanted : "/dashboard";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      setUser(await api<User>(`/auth/${mode}`, { method: "POST", body }));
      router.push(next);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-paper text-ink lg:grid-cols-2">
      <div className="hidden flex-col justify-end bg-midnight p-14 text-paper lg:flex">
        <p className="font-display max-w-[14ch] text-6xl leading-[1.02] font-semibold">Your words, made natural. Your original, kept.</p>
        <p className="mt-6 max-w-[40ch] text-fog">An account keeps your document history and raises your limits.</p>
      </div>
      <div className="flex items-center justify-center px-5 pt-24 pb-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h1 className="mb-6 text-4xl font-semibold">{signup ? "Create your account" : "Sign in"}</h1>
          {signup && <Field id="name" name="name" label="Name" autoComplete="name" required maxLength={80} />}
          <Field id="email" name="email" label="Email" type="email" autoComplete="email" required />
          <Field id="password" name="password" label="Password" type="password" required maxLength={128}
            minLength={signup ? 10 : undefined} autoComplete={signup ? "new-password" : "current-password"}
            hint={signup ? "At least 10 characters." : undefined} />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Working…" : signup ? "Create account" : "Sign in"}
          </Button>
          <p className="text-sm text-mute">
            {signup ? "Already have an account? " : "New to TextPure? "}
            <Link className="text-violet underline" href={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create one"}</Link>
          </p>
          {signup && <p className="text-xs text-mute">By creating an account you accept the <Link className="underline" href="/terms">Terms</Link> and <Link className="underline" href="/privacy">Privacy Policy</Link>.</p>}
        </form>
      </div>
    </div>
  );
}
