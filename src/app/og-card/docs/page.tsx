import { notFound } from "next/navigation";
import DocsCard from "./DocsCard";

// The source of docs.xyra.dev's link cover (public/og/docs.png). Dev only —
// `bash scripts/og-card.sh <port> public/og/docs.png /og-card/docs`.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DocsCard />;
}
