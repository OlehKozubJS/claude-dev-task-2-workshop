import { Router } from "express";
import type { RequestHandler } from "express";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const swaggerUiDir = path.dirname(
  require.resolve("swagger-ui-dist/package.json"),
);

export const OPENAPI_FILE = path.join(
  import.meta.dirname,
  "../../docs/openapi.yaml",
);

// Every URL is absolute: the page is served at /docs, without a trailing
// slash, where a relative URL would leave /docs/. `validatorUrl: null` keeps
// Swagger UI from calling validator.swagger.io.
const DOCS_PAGE = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>mediateka-api</title>
    <link rel="stylesheet" href="/docs/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/docs/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: "/docs/openapi.yaml",
        dom_id: "#swagger-ui",
        validatorUrl: null,
      });
    </script>
  </body>
</html>
`;

// Only the files the page loads: the package also holds a demo page that
// points to a third-party host.
const SWAGGER_UI_FILES = ["swagger-ui.css", "swagger-ui-bundle.js"];

// Sends `file` from `dir`. With `root`, the dotfiles rule applies only to
// `file`; with an absolute path alone, `send` would also reject a dot folder
// above it, such as ~/.local, and answer 404.
export function sendFileFrom(dir: string, file: string): RequestHandler {
  return (_req, res) => {
    res.sendFile(file, { root: dir });
  };
}

export const docsRouter = Router();

docsRouter.get("/", (_req, res) => {
  res.type("html").send(DOCS_PAGE);
});

docsRouter.get(
  "/openapi.yaml",
  sendFileFrom(path.dirname(OPENAPI_FILE), path.basename(OPENAPI_FILE)),
);

for (const file of SWAGGER_UI_FILES) {
  docsRouter.get(`/${file}`, sendFileFrom(swaggerUiDir, file));
}
