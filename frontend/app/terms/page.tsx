import type { Metadata } from "next";
import { Legal } from "@/components/legal";

export const metadata: Metadata = { title: "Terms of Service" };

export default function Terms() {
  return (
    <Legal title="Terms of Service" intro="The rules for using TextPure." sections={[
      ["The service", "TextPure rewrites documents you submit into more natural writing when you ask it to, and keeps your original unchanged."],
      ["Review and responsibility", "Rewritten text can contain mistakes or shift meaning, so check it before using it. Nothing here promises how an AI detector will judge it. You are responsible for following the rules that apply to you about AI assistance, including academic integrity rules."],
      ["Your content", "You keep all rights to what you submit. You give the service permission to store and process it only to provide the service, for the retention period of your plan."],
      ["Acceptable use", "Submit only material you have the right to process. Do not upload unlawful content or malware, probe other users' data, or get around rate or plan limits."],
      ["Accounts", "Keep your password private. You are responsible for activity under your account. Accounts that abuse the service may be suspended."],
      ["Paid plans", "Where enabled, plans renew monthly until cancelled from the billing portal. The price shown at Stripe checkout is the price charged."],
      ["Warranty and liability", "The service is provided as is, without warranty. To the extent the law allows, the operator is not liable for decisions made from its results or for indirect losses."],
    ]} />
  );
}
