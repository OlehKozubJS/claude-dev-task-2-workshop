import { Router } from "express";
import { authenticate } from "../middleware/authenticate.ts";
import { validate } from "../middleware/validate.ts";
import { login, logout, me, register } from "./auth.controller.ts";
import { loginSchema, registerSchema } from "./auth.schema.ts";

export const authRouter = Router();

authRouter.post("/register", validate({ body: registerSchema }), register);
authRouter.post("/login", validate({ body: loginSchema }), login);
authRouter.post("/logout", logout);
authRouter.get("/me", authenticate, me);
