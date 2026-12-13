import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign Up" };

export default function Signup() {
  return <Suspense><AuthForm mode="signup" /></Suspense>;
}
