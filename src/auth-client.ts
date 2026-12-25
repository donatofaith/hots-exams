import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

// Logins go through this site's own address (see api/auth.ts), so phones keep the login cookie.
const authUrl = window.location.origin + "/neon-auth";
export const authClient = createAuthClient(authUrl, { adapter: BetterAuthReactAdapter({ fetchOptions: { credentials: "include" } }) });
