import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function configure(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return {
      agentRules: false,
      pageExtensions: ["dev.tsx", "dev.ts", "tsx", "ts", "jsx", "js"],
      devIndicators: false,
    };
  }

  return process.env.SE_CONNECT_STANDALONE === "1" ? { output: "standalone" } : {};
}
