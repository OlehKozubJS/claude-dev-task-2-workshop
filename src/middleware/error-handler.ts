import type { NextFunction, Request, Response } from "express";
import { isHttpError } from "http-errors";
import { ZodError } from "zod";

// Key in `errors` for a problem with the body as a whole.
const BODY_FIELD = "body";

type ValidationIssue = {
  path: PropertyKey[];
  message: string;
};

// One entry per field: an "unrecognized_keys" issue names several fields.
function toValidationIssues(error: ZodError): ValidationIssue[] {
  return error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys"
      ? issue.keys.map((key) => ({
          path: [...issue.path, key],
          message: "Unrecognized key",
        }))
      : [{ path: issue.path, message: issue.message }],
  );
}

function validationErrorBody(error: ZodError) {
  const issues = toValidationIssues(error);
  const errors = new Map<string, string[]>();
  for (const { path, message } of issues) {
    const field = path.length === 0 ? BODY_FIELD : String(path[0]);
    errors.set(field, [...(errors.get(field) ?? []), message]);
  }
  const first = issues[0];
  const path = first?.path.map(String).join(".") ?? "";
  const text = first?.message ?? "Invalid request";
  return {
    message: path === "" ? text : `${path}: ${text}`,
    errors: Object.fromEntries(errors),
  };
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json(validationErrorBody(err));
    return;
  }

  if (isHttpError(err)) {
    const message = err.expose ? err.message : "Internal server error";
    // A 400 from express.json(): malformed JSON or a body that is not an
    // object or an array.
    if (err.status === 400) {
      res.status(400).json({ message, errors: { [BODY_FIELD]: [message] } });
      return;
    }
    res.status(err.status).json({ message });
    return;
  }

  res.err = err instanceof Error ? err : new Error(String(err));
  res.status(500).json({ message: "Internal server error" });
}
