import { SearchX } from "lucide-react";
import Link from "next/link";
import { Empty } from "@/ui/kit/bits";
import { buttonClass } from "@/ui/kit/button";

export default function NotFound() {
  return <Empty icon={SearchX} title="We could not find that" action={<Link href="/app" className={buttonClass("primary")}>Back to requests</Link>}>It may belong to an earlier demo. Resetting the demo gives everything new ids.</Empty>;
}
