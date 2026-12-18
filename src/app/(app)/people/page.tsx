import { redirect } from "next/navigation";

/** People and cohorts used to share this page; each now has its own. */
export default function People() {
  redirect("/students");
}
