import type { Metadata } from "next";
import { Legal } from "@/components/legal";

export const metadata: Metadata = { title: "Terms of Service" };

export default function Terms() {
  return (
    <Legal title="Terms of Service" intro="The rules for using TextPure." sections={[
      ["The service", "TextPure analyzes writing patterns in documents you submit and checks that stored content has not changed. It does not edit your documents."],
      ["Estimates are not findings", "AI-likelihood results are experimental estimates with unknown accuracy. They are not evidence of authorship. You must not use them as the sole basis for any academic, employment, legal or other decision about a person."],
      ["Your content", "You keep all rights to what you submit. You give the service permission to store and process it only to provide your analysis, for the retention period of your plan."],
      ["Acceptable use", "Submit only material you have the right to process. Do not upload unlawful content or malware, probe other users' data, or get around rate or plan limits."],
      ["Accounts", "Keep your password private. You are responsible for activity under your account. Accounts that abuse the service may be suspended."],
      ["Paid plans", "Where enabled, plans renew monthly until cancelled from the billing portal. The price shown at Stripe checkout is the price charged."],
      ["Warranty and liability", "The service is provided as is, without warranty. To the extent the law allows, the operator is not liable for decisions made from its results or for indirect losses."],
    ]} />
  );
}
