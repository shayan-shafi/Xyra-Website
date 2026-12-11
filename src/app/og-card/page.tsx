import { notFound } from "next/navigation";
import OgCard from "./OgCard";

// The source of the link cover (src/app/opengraph-image.png): the web app's
// brain, rendered at 1200×630. Dev only — `bash scripts/og-card.sh` (with
// `npm run dev` running) screenshots it into the cover.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <OgCard />;
}
