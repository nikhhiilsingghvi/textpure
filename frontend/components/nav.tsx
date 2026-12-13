"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "./providers";
import { Button } from "./ui/button";

const LINKS = [
  { href: "/#product", label: "Product" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export function Logo() {
  return (
    <Link href="/" className="font-display flex items-center gap-2 text-lg font-semibold tracking-tight">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
        <path d="M4 2h9l5 5v13H4z" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7 12.5l3 3 5-6" fill="none" stroke="#8b5cff" strokeWidth="2" />
      </svg>
      TextPure
    </Link>
  );
}

export function Nav() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  const signOut = async () => {
    await logout();
    setOpen(false);
    router.push("/");
  };

  const actions = loading ? <div className="h-9 w-40" /> : user ? (
    <>
      <Button asChild variant="ghost" size="sm"><Link href="/history">History</Link></Button>
      <Button variant="ghost" size="sm" onClick={signOut}>Sign out</Button>
      <Button asChild size="sm"><Link href="/dashboard">Dashboard</Link></Button>
    </>
  ) : (
    <>
      <Button asChild variant="ghost" size="sm"><Link href="/login">Sign In</Link></Button>
      <Button asChild size="sm"><Link href="/signup">Get Started</Link></Button>
    </>
  );

  return (
    <header className={cn("fixed inset-x-0 top-0 z-40 text-paper transition-colors duration-300",
      // Pages without a dark opening band need the solid bar from the start.
      (scrolled || open || ["/dashboard", "/history", "/analyzer"].includes(pathname)) && "border-b border-white/10 bg-midnight/85 backdrop-blur-xl")}>
      <div className="shell flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-7 text-sm text-fog lg:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}
              className="transition hover:text-paper aria-[current=page]:text-paper">{l.label}</Link>
          ))}
        </nav>
        <div className="hidden items-center gap-1.5 lg:flex">{actions}</div>
        <button type="button" className="cursor-pointer p-2 lg:hidden" aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} className="overflow-hidden lg:hidden">
            <nav aria-label="Mobile" className="shell flex flex-col gap-1 pb-5">
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} onClick={() => setOpen(false)}
                  className="font-display border-b border-white/10 py-3 text-xl">{l.label}</Link>
              ))}
              <Link href="/analyzer" className="font-display border-b border-white/10 py-3 text-xl">Analyzer</Link>
              <div className="flex flex-wrap gap-2 pt-4">{actions}</div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

export function Footer() {
  const pathname = usePathname();
  if (pathname === "/analyzer") return null;
  return (
    <footer className="border-t border-white/10 bg-midnight py-12 text-sm text-fog">
      <div className="shell flex flex-col gap-8 md:flex-row md:justify-between">
        <div>
          <div className="text-paper"><Logo /></div>
          <p className="mt-3">Your Words. Your Identity. Untouched.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-14 gap-y-2 sm:grid-cols-3">
          {[["/analyzer", "Analyzer"], ["/features", "Features"], ["/how-it-works", "How It Works"],
            ["/pricing", "Pricing"], ["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]].map(([href, label]) => (
            <Link key={href} href={href} className="hover:text-paper">{label}</Link>
          ))}
        </nav>
      </div>
      <p className="shell meta mt-10">AI-likelihood is an estimate, never proof of authorship.</p>
    </footer>
  );
}
