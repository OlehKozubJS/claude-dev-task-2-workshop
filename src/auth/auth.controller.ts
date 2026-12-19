import type { Request, Response } from "express";
import {
  clearSessionCookie,
  getAuthUser,
  readSessionToken,
  setSessionCookie,
} from "../middleware/authenticate.ts";
import type { LoginInput, RegisterInput } from "./auth.schema.ts";
import * as authService from "./auth.service.ts";

export async function register(
  req: Request<Record<string, string>, unknown, RegisterInput>,
  res: Response,
): Promise<void> {
  const { user, token } = await authService.register(req.body);
  setSessionCookie(res, token);
  res.status(201).json(user);
}

export async function login(
  req: Request<Record<string, string>, unknown, LoginInput>,
  res: Response,
): Promise<void> {
  const { user, token } = await authService.login(req.body);
  setSessionCookie(res, token);
  res.json(user);
}

export async function logout(req: Request, res: Response): Promise<void> {
  const token = readSessionToken(req);
  if (token !== undefined) {
    await authService.logout(token);
  }
  clearSessionCookie(res);
  res.status(204).end();
}

export function me(_req: Request, res: Response): void {
  res.json(getAuthUser(res));
}
