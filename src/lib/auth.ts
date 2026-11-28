import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { LoginAttempt } from "@/models/LoginAttempt";
import { loginSchema } from "@/lib/validators/auth";

export const { handlers, signIn, signOut, auth } = NextAuth({
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          throw new Error("Invalid credentials format");
        }

        const { email, password } = parsed.data;
        const normalizedEmail = email.toLowerCase().trim();

        await connectDB();

        // Check rate limiting / lockout (15 min lock after 5 failures)
        const now = new Date();
        const attemptDoc = await LoginAttempt.findOne({ email: normalizedEmail });

        if (attemptDoc?.lockedUntil && attemptDoc.lockedUntil > now) {
          const remainingMinutes = Math.ceil(
            (attemptDoc.lockedUntil.getTime() - now.getTime()) / (1000 * 60)
          );
          throw new Error(`Account temporarily locked. Kripya ${remainingMinutes} minute baad dobara prayas karein.`);
        }

        const user = await User.findOne({
          $or: [{ email: normalizedEmail }, { username: normalizedEmail }],
        });

        if (!user || !user.isActive) {
          await recordFailedAttempt(normalizedEmail);
          throw new Error("Invalid email or password");
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          await recordFailedAttempt(normalizedEmail);
          throw new Error("Invalid email or password");
        }

        // Reset failed login attempts on successful login
        if (attemptDoc) {
          await LoginAttempt.deleteOne({ email: normalizedEmail });
        }

        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          mustChangePassword: user.mustChangePassword || false,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: "admin" | "staff" }).role || "staff";
        token.name = user.name;
        token.email = user.email;
        token.mustChangePassword = (user as { mustChangePassword?: boolean }).mustChangePassword;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "admin" | "staff";
        session.user.name = token.name as string;
        session.user.email = token.email as string;
        session.user.mustChangePassword = Boolean(token.mustChangePassword);
      }
      return session;
    },
  },
  secret: process.env.AUTH_SECRET,
});

async function recordFailedAttempt(email: string) {
  const now = new Date();
  const attemptDoc = await LoginAttempt.findOne({ email });

  if (!attemptDoc) {
    await LoginAttempt.create({
      email,
      attempts: 1,
      lastAttemptAt: now,
    });
    return;
  }

  // If previous attempt was over 15 mins ago, reset count
  if (now.getTime() - attemptDoc.lastAttemptAt.getTime() > 15 * 60 * 1000) {
    attemptDoc.attempts = 1;
    attemptDoc.lockedUntil = undefined;
    attemptDoc.lastAttemptAt = now;
    await attemptDoc.save();
    return;
  }

  attemptDoc.attempts += 1;
  attemptDoc.lastAttemptAt = now;

  if (attemptDoc.attempts >= 5) {
    attemptDoc.lockedUntil = new Date(now.getTime() + 15 * 60 * 1000);
  }

  await attemptDoc.save();
}
