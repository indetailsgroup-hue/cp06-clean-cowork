/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /**
   * CP-06 + trisodium citrate 0.3% color-stability overlay toggle.
   * Accepts the literal string "true" to enable; any other value = OFF.
   * CONDITIONAL-GO — default OFF, never flip in production without
   * food-science-reviewer sign-off + triangle-test PASS.
   */
  readonly VITE_CP06_CITRATE_OVERLAY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}