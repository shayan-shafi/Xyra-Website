import { redirect } from "next/navigation";

// The Growth tab (the alpha waitlist as an invite queue) is retired: there is
// no application anymore. Old links land on the Users roster's waitlist view.
// Email Ops still lives at /admin/growth/email (its own nav entry).
export default function GrowthPage() {
  redirect("/admin/users?view=waitlist");
}
