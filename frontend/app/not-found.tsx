import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="shell flex min-h-[80vh] flex-col items-start justify-center gap-6">
      <h1 className="text-6xl font-semibold">That page does not exist.</h1>
      <Button asChild><Link href="/">Go to the home page</Link></Button>
    </div>
  );
}
