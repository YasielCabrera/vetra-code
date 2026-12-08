import { routes, type VercelConfig } from "@vercel/config/v1";

/**
 * Static hosted renderer configuration.
 *
 * Vetra intentionally has no inherited production router or upstream channel
 * origins. A Vetra-owned deployment can add channel routing when that
 * infrastructure exists.
 */
export const config: VercelConfig = {
  buildCommand: "vp run --filter @t3tools/web build",
  git: {
    deploymentEnabled: false,
  },
  // Vercel's cached node_modules is linked to the workspace's .pnpm-store.
  installCommand:
    "npm install -g vite-plus && vp exec -w -- env pnpm_config_store_dir=.pnpm-store vp install --ignore-scripts --filter '@t3tools/scripts...' --filter '@t3tools/web...'",
  rewrites: [routes.rewrite("/(.*)", "/index.html")],
};
