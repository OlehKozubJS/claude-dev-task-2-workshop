import type { Request, Response } from "express";
import { getAuthUser } from "../middleware/authenticate.ts";
import type {
  CreateMediaInput,
  ListMediaQuery,
  MediaIdParams,
  UpdateMediaInput,
} from "./media.schema.ts";
import * as mediaService from "./media.service.ts";

type QueryLocals = { query: ListMediaQuery };
type ParamsLocals = { params: MediaIdParams };

export async function list(
  _req: Request,
  res: Response<unknown, QueryLocals>,
): Promise<void> {
  const user = getAuthUser(res);
  const { status, type, page, perPage, sort, order } = res.locals.query;
  res.json(
    await mediaService.list(user.id, {
      status,
      type,
      page,
      perPage,
      sort,
      order,
    }),
  );
}

export async function getById(
  _req: Request,
  res: Response<unknown, ParamsLocals>,
): Promise<void> {
  const user = getAuthUser(res);
  res.json(await mediaService.getById(user.id, res.locals.params.id));
}

export async function create(
  req: Request<Record<string, string>, unknown, CreateMediaInput>,
  res: Response,
): Promise<void> {
  const user = getAuthUser(res);
  const item = await mediaService.create(user.id, req.body);
  res.status(201).json(item);
}

export async function update(
  req: Request<Record<string, string>, unknown, UpdateMediaInput>,
  res: Response<unknown, ParamsLocals>,
): Promise<void> {
  const user = getAuthUser(res);
  const { id } = res.locals.params;
  res.json(await mediaService.update(user.id, id, req.body));
}

export async function remove(
  _req: Request,
  res: Response<unknown, ParamsLocals>,
): Promise<void> {
  const user = getAuthUser(res);
  await mediaService.remove(user.id, res.locals.params.id);
  res.status(204).end();
}
