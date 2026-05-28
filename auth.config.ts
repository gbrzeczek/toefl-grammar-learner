import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

// Edge-safe config (no database adapter). Shared by middleware and the full
// auth instance in auth.ts.
export const authConfig = {
  trustHost: true,
  providers: [Google],
  pages: {
    signIn: "/signin",
  },
  session: { strategy: "jwt" },
  callbacks: {
    session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const onSignin = nextUrl.pathname.startsWith("/signin");
      if (onSignin) {
        if (isLoggedIn) return Response.redirect(new URL("/", nextUrl));
        return true;
      }
      return isLoggedIn; // false → redirect to pages.signIn
    },
  },
} satisfies NextAuthConfig;
