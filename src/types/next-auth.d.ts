import "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      isAdmin: boolean;
      emailConfirmed: boolean;
      sessionId: string;
    };
  }

  interface User {
    id: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    sv?: number;
    sid?: string;
    emailVerifiedBool?: boolean;
    isAdmin?: boolean;
  }
}
