import { app } from "./app.ts";
import { env } from "./config/env.ts";
import { logger } from "./logger.ts";

app.listen(env.PORT, (error) => {
  if (error) {
    throw error;
  }
  logger.info(`Server listening on http://localhost:${env.PORT}`);
});
