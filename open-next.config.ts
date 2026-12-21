import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// The pilot app is almost entirely request-time data (stock, runs, orders),
// so no R2 incremental cache is configured. Add one later if static pages grow.
export default defineCloudflareConfig({});
