import { redirect } from "next/navigation";

/** The list lives at /app. People who shorten a request's address should land there. */
export default function RequestsPage() {
  redirect("/app");
}
