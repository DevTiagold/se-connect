import { notFound } from "next/navigation";
import { LiveKitProbe } from "./probe";

export const metadata = { title: "Prova de conceito LiveKit", robots: { index: false }, referrer: "no-referrer" };

export default function LiveKitProbePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <LiveKitProbe />;
}
