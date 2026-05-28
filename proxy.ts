import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

// Edge-safe auth instance (no DB adapter) for route protection.
// Next.js 16 renamed the "middleware" convention to "proxy".
export const { auth: proxy } = NextAuth(authConfig);

export default proxy;

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"],
};
