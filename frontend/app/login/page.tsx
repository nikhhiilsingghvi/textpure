import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign In" };

export default function Login() {
  return <Suspense><AuthForm mode="login" /></Suspense>;
}
