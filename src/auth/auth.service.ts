import { randomBytes } from "node:crypto";
import { compare, hash } from "bcryptjs";
import createError from "http-errors";
import { Prisma } from "../../generated/prisma/client.ts";
import { prisma } from "../db/prisma.ts";
import { hashToken } from "../helpers/hash-token.ts";
import type { LoginInput, RegisterInput } from "./auth.schema.ts";

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Compared against when the email is unknown, so that login takes the same
// time whether the email exists or not.
const DUMMY_PASSWORD_HASH =
  "$2b$10$eTmyy..g5PXmSe/7YoZlpOMiT.VPLHezXMjNwM41UkAyk99.UvHiC";

export type AuthUser = {
  id: number;
  email: string;
};

type AuthResult = {
  user: AuthUser;
  token: string;
};

async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return token;
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const passwordHash = await hash(input.password, 10);
  try {
    const user = await prisma.user.create({
      data: { email: input.email, passwordHash },
      select: { id: true, email: true },
    });
    const token = await createSession(user.id);
    return { user, token };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw createError(409, "Email is already taken");
    }
    throw error;
  }
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });
  const passwordMatches = await compare(
    input.password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );
  if (user === null || !passwordMatches) {
    throw createError(401, "Invalid email or password");
  }
  const token = await createSession(user.id);
  return { user: { id: user.id, email: user.email }, token };
}

export async function logout(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function findUserBySessionToken(
  token: string,
): Promise<AuthUser | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      expiresAt: true,
      user: { select: { id: true, email: true } },
    },
  });
  if (session === null) {
    return null;
  }
  if (session.expiresAt <= new Date()) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }
  return session.user;
}
