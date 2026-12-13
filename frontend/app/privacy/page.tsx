import type { Metadata } from "next";
import { Legal } from "@/components/legal";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function Privacy() {
  return (
    <Legal title="Privacy Policy" intro="What TextPure stores, why, and for how long." sections={[
      ["What we store", "For an account: your name, email address and a one-way hash of your password. For each document: the document you submitted, its extracted text, any rewritten version, fingerprints, counts and the title."],
      ["How long documents are kept", "Without an account, one hour. On Free, 24 hours; Pro, 30 days; Business, 90 days. When the period ends the file, text and report are erased. Signed-in users keep a summary line (title, date and counts) until they delete it. Cleanup runs every five minutes, and database backups made by the operator may hold copies for longer."],
      ["What we do not do", "TextPure does not train models on your documents or sell them. Strict mode sends your text to no model. Application logs do not record document text, titles or email addresses. Web server access logs record IP addresses and request paths."],
      ["Natural rewriting", "When you choose it, your text is sent to the language model this server is configured with. That may run on the same machine or be an external service, whose own privacy terms then apply. The workspace says which before you start."],
      ["Cookies", "One cookie keeps you signed in. Visitors without an account get a short-lived cookie that lets only their browser open their own analysis. There are no advertising or analytics cookies."],
      ["Payments", "If paid plans are enabled, Stripe processes payments on its own pages. TextPure stores Stripe's customer and subscription identifiers, never card details."],
      ["Your choices", "Delete any document from your history, or delete your account from the dashboard. Deleting an account erases its documents and cancels any subscription."],
      ["Security", "Passwords are hashed with Argon2. Uploads are checked for type and size. Stored documents rely on the security of the server and database, which the operator is responsible for, including encryption in transit and at rest."],
    ]} />
  );
}
