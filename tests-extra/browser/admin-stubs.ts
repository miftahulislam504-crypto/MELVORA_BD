// Stands in for the browser Supabase client: the admin screens only need a token and the signed-in email.
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url ?? __filename);
const filename = require_.resolve("../../src/lib/supabase-browser");
export const auth = { token: "token-alice" as string | null, email: "alice@example.com", signedOut: 0 };
require_.cache[filename] = {
  id: filename, filename, loaded: true, children: [], paths: [], parent: null, path: "",
  exports: {
    getAccessToken: async () => auth.token,
    getBrowserSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { user: { email: auth.email } } } }), signOut: async () => { auth.signedOut++; return {}; } } }),
  },
} as unknown as NodeJS.Module;
