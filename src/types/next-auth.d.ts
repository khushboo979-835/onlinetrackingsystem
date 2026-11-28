import "next-auth";

declare module "next-auth" {
  interface User {
    role?: "admin" | "staff";
    mustChangePassword?: boolean;
  }

  interface Session {
    user: {
      id: string;
      role: "admin" | "staff";
      name?: string | null;
      email?: string | null;
      mustChangePassword?: boolean;
    };
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id?: string;
    role?: "admin" | "staff";
    mustChangePassword?: boolean;
  }
}
