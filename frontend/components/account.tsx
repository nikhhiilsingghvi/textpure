"use client";

import { ChevronLeft, ChevronRight, FileText, Search, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { DocumentSummary, Usage, User } from "@/lib/types";
import { formatDate, retention } from "@/lib/utils";
import { useAuth } from "./providers";
import { Button } from "./ui/button";
import { Modal } from "./ui/dialog";
import { Field, Skeleton } from "./ui/field";

/** Sends signed-out visitors to sign in, then back here. */
function Private({ children }: { children: (user: User) => ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    // Signing out navigates home on its own; only redirect visitors who never had a session.
    if (!loading && !user && window.location.pathname === path) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, user, router, path]);
  return (
    <div className="min-h-screen bg-paper pt-28 pb-24 text-ink">
      <div className="shell">
        {user ? children(user) : <div className="space-y-4" aria-label="Loading"><Skeleton className="h-12 w-72" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}
      </div>
    </div>
  );
}

function DocumentList({ items, onDelete }: { items: DocumentSummary[]; onDelete?: (d: DocumentSummary) => void }) {
  return (
    <ul className="border-t border-ink/15">
      {items.map((d) => (
        <li key={d.id} className="flex items-center gap-4 border-b border-ink/15">
          <Link href={`/analyzer?doc=${d.id}`} className="group flex min-w-0 flex-1 items-center gap-4 py-4">
            <FileText size={18} aria-hidden className="shrink-0 text-violet" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium group-hover:text-violet">{d.title}</span>
              <span className="meta text-mute">{formatDate(d.created_at)} · {d.source_type} · {d.words.toLocaleString()} words{d.content_deleted && " · content deleted"}</span>
            </span>
            <span className="font-display text-right text-xl">{d.ai_likelihood === null ? "n/a" : `${d.ai_likelihood}%`}</span>
          </Link>
          {onDelete && <button type="button" aria-label={`Delete ${d.title}`} onClick={() => onDelete(d)} className="cursor-pointer p-2 text-mute hover:text-red-600"><Trash2 size={17} /></button>}
        </li>
      ))}
    </ul>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-dashed border-ink/25 px-6 py-12 text-center">
      <p className="font-display text-xl">{title}</p>
      <p className="mt-1 text-sm text-mute">{body}</p>
      <Button asChild className="mt-5"><Link href="/analyzer">Analyze a document</Link></Button>
    </div>
  );
}

type Stats = { documents: number; words: number; average_likelihood: number | null; usage: Usage };

export function Dashboard() {
  return <Private>{(user) => <DashboardBody user={user} />}</Private>;
}

function DashboardBody({ user }: { user: User }) {
  const { setUser, refresh, logout } = useAuth();
  const router = useRouter();
  const checkout = useSearchParams().get("checkout");
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<DocumentSummary[] | null>(null);
  const [billing, setBilling] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    Promise.all([api<Stats>("/stats"), api<{ items: DocumentSummary[] }>("/documents?limit=5"), api<{ billing_enabled: boolean }>("/billing/plans")])
      .then(([s, d, b]) => { setStats(s); setRecent(d.items); setBilling(b.billing_enabled); })
      .catch((e) => setError(e.message));
    refresh();
  }, [refresh]);

  const submit = (key: string, run: (body: Record<string, string>) => Promise<string>) => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      const message = await run(Object.fromEntries(new FormData(form)) as Record<string, string>);
      setNotice((n) => ({ ...n, [key]: message }));
    } catch (e) {
      setNotice((n) => ({ ...n, [key]: (e as Error).message }));
    }
  };

  const openPortal = async () => {
    try {
      window.location.href = (await api<{ url: string }>("/billing/portal", { method: "POST" })).url;
    } catch (e) {
      setNotice((n) => ({ ...n, billing: (e as Error).message }));
    }
  };

  const usage = stats?.usage ?? user.usage;
  return (
    <div className="space-y-14">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-4xl font-semibold md:text-5xl">Welcome, {user.name}</h1>
          <p className="mt-2 text-mute">{user.email}</p>
        </div>
        <Button asChild size="lg"><Link href="/analyzer"><Upload size={17} /> Upload a document</Link></Button>
      </header>
      {checkout === "success" && <p role="status" className="rounded-md bg-violet/10 p-4">Payment received. Your plan updates as soon as Stripe confirms it.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}

      <dl aria-label="Usage statistics" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-ink/15 bg-ink/15 lg:grid-cols-4">
        {[["Analyses this month", stats ? `${usage.used} / ${usage.limit}` : null], ["Saved documents", stats?.documents.toLocaleString()],
          ["Words analyzed", stats?.words.toLocaleString()], ["Average likelihood", stats ? (stats.average_likelihood === null ? "n/a" : `${stats.average_likelihood}%`) : null]].map(([label, value]) => (
          <div key={label} className="bg-sheet p-5">
            <dt className="text-sm text-mute">{label}</dt>
            <dd className="font-display mt-2 text-3xl">{value ?? <Skeleton className="h-9 w-20" />}</dd>
          </div>
        ))}
      </dl>

      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-2xl font-semibold">Recent analyses</h2>
          <Link href="/history" className="text-sm text-violet underline">All history</Link>
        </div>
        {recent === null ? <Skeleton className="h-40" /> : recent.length ? <DocumentList items={recent} />
          : <Empty title="Nothing analyzed yet" body="Your latest five analyses will be listed here." />}
      </section>

      <section className="grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="text-2xl font-semibold">Subscription</h2>
          <p className="font-display mt-4 text-3xl">{usage.plan_name} plan</p>
          <div className="mt-4 h-1.5 bg-ink/10"><div className="h-full bg-violet" style={{ width: `${Math.min(100, (usage.used / usage.limit) * 100)}%` }} /></div>
          <p className="mt-2 text-sm text-mute">{usage.used} of {usage.limit} analyses used this month. Content is kept for {retention(usage.retention_hours)}.</p>
          <div className="mt-4 flex gap-3">
            <Button asChild variant="outline"><Link href="/pricing">Compare plans</Link></Button>
            {billing && user.plan !== "free" && <Button onClick={openPortal}>Manage billing</Button>}
          </div>
          {!billing && <p className="meta mt-3 text-mute">Payments are not set up on this server.</p>}
          <p role="status" className="mt-2 text-sm">{notice.billing}</p>
        </div>

        <div className="space-y-8">
          <h2 className="text-2xl font-semibold">Account settings</h2>
          <form onSubmit={submit("name", async (body) => { setUser(await api<User>("/account", { method: "PATCH", body })); return "Name saved."; })} className="flex flex-wrap items-end gap-3">
            <Field id="name" name="name" label="Display name" defaultValue={user.name} required maxLength={80} className="min-w-52 flex-1" />
            <Button type="submit" variant="outline">Save name</Button>
            <p role="status" className="w-full text-sm">{notice.name}</p>
          </form>
          <form onSubmit={submit("password", async (body) => { await api("/account/password", { method: "POST", body }); return "Password changed. Other sessions were signed out."; })} className="space-y-3">
            <Field id="current_password" name="current_password" type="password" label="Current password" required autoComplete="current-password" />
            <Field id="new_password" name="new_password" type="password" label="New password" required minLength={10} autoComplete="new-password" />
            <Button type="submit" variant="outline">Change password</Button>
            <p role="status" className="text-sm">{notice.password}</p>
          </form>
          <div className="flex flex-wrap gap-3 border-t border-ink/15 pt-5">
            <Button variant="outline" onClick={async () => { await logout(); router.push("/"); }}>Sign out</Button>
            <Button variant="danger" onClick={() => setDeleting(true)}>Delete account</Button>
          </div>
        </div>
      </section>

      <Modal open={deleting} onOpenChange={setDeleting} title="Delete your account?" description="Your documents and history are erased, any subscription is cancelled, and this cannot be undone.">
        <form onSubmit={submit("delete", async (body) => { await api("/account", { method: "DELETE", body }); window.location.assign("/"); return ""; })} className="space-y-3">
          <Field id="delete_password" name="password" type="password" label="Confirm with your password" required autoComplete="current-password" />
          <p role="alert" className="text-sm text-red-700">{notice.delete}</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(false)}>Keep account</Button>
            <Button type="submit" variant="danger">Delete permanently</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const PAGE = 20;

export function History() {
  return <Private>{() => <HistoryBody />}</Private>;
}

function HistoryBody() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; items: DocumentSummary[] } | null>(null);
  const [target, setTarget] = useState<DocumentSummary | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ total: number; items: DocumentSummary[] }>(`/documents?q=${encodeURIComponent(query)}&offset=${page * PAGE}&limit=${PAGE}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [query, page]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const remove = async () => {
    if (!target) return;
    try {
      await api(`/documents/${target.id}`, { method: "DELETE" });
      setTarget(null);
      if (data?.items.length === 1 && page > 0) setPage(page - 1);
      else load();
    } catch (e) {
      setError((e as Error).message);
      setTarget(null);
    }
  };

  return (
    <>
      <h1 className="text-4xl font-semibold md:text-5xl">Document history</h1>
      <div className="relative mt-8 mb-6 max-w-md">
        <Search size={16} aria-hidden className="absolute top-3.5 left-3 text-mute" />
        <input aria-label="Search by title" placeholder="Search by title" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }}
          className="h-11 w-full rounded-md border border-ink/15 bg-white pr-3 pl-9" />
      </div>
      {error && <p role="alert" className="mb-4 text-red-700">{error}</p>}
      {!data ? <Skeleton className="h-64" /> : data.items.length ? (
        <>
          <DocumentList items={data.items} onDelete={setTarget} />
          {data.total > PAGE && (
            <div className="mt-5 flex items-center justify-end gap-3 text-sm">
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></Button>
              Page {page + 1} of {Math.ceil(data.total / PAGE)}
              <Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></Button>
            </div>
          )}
        </>
      ) : query ? <p className="text-mute">No titles match “{query}”.</p>
        : <Empty title="Your history is empty" body="Analyses you run while signed in are listed here." />}
      <Modal open={!!target} onOpenChange={(open) => !open && setTarget(null)} title="Delete this analysis?" description={`“${target?.title}” and its report will be permanently removed.`}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setTarget(null)}>Keep it</Button>
          <Button variant="danger" onClick={remove}>Delete permanently</Button>
        </div>
      </Modal>
    </>
  );
}
