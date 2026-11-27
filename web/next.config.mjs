/** @type {import("next").NextConfig} */
const nextConfig = {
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
