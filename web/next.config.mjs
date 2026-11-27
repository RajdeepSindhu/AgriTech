import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));

/** @type {import("next").NextConfig} */
const nextConfig = {
  // The database lives outside web/ (../Dataset). Trace from the repo root and bundle the file
  // with every server route, so hosted deployments (e.g. Vercel) ship it alongside the code.
  outputFileTracingRoot: path.join(projectDir, ".."),
  outputFileTracingIncludes: {
    "/*": ["../Dataset/agritech_analytics.db"],
    "/**": ["../Dataset/agritech_analytics.db"],
  },
  // Cache Components: pages prerender a static shell; anything reading per-request data must sit
  // under <Suspense> (our data components call connection() for this).
  cacheComponents: true,
  // Prefetch the static part of linked pages so navigation feels instant
  partialPrefetching: true,
  // React Compiler memoises components automatically (no manual useMemo/useCallback needed)
  reactCompiler: true,
  // Let `next dev` serve its scripts when the app is opened as 127.0.0.1 instead of localhost
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
