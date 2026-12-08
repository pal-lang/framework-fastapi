/** The FastAPI framework plugin (framework contract 2): queries over Python, a refine hook, and the `http` facet. */
import { readFileSync } from "node:fs";
import { refine } from "./refine.js";

const topic = readFileSync(new URL("./docs/fastapi.md", import.meta.url), "utf8");

export default {
  queries: { python: new URL("./queries/python.scm", import.meta.url) },
  refine,
  /** FastAPI serves HTTP: routes, requests, redirects and error responses. */
  http: {
    /** A path parameter: `/todos/{todo_id}`, `/files/{path:path}`. */
    pathParameter: String.raw`^\{[^}]*\}$`,
    /** A test client's request methods (`client.post("/todos")`, Starlette's and httpx's): the path is the first argument. */
    requestMembers: ["get", "post", "put", "patch", "delete", "head", "options"],
    /** Starlette tries a router's routes in the order they are added: of two that match a path, the one declared first serves it. */
    matchOrder: "declared",
    /** Error responses the code returns (a response class with a status of 400 or more): survey counts them beside raises. */
    refusals: { python: new URL("./queries/refusals.scm", import.meta.url) },
    /** Redirects the code returns (`RedirectResponse(url="/login")`): survey follows a literal path to its entry. */
    redirects: { python: new URL("./queries/redirects.scm", import.meta.url) },
  },
  /** A source whose project depends on FastAPI. */
  detectUse(files, source) {
    const project = source.split("/").slice(0, -1).join("/") || ".";
    const named = (path) => /(^|[\s"'\[,])fastapi\b/i.test(files.read(path) ?? "");
    return ["requirements.txt", "pyproject.toml", "setup.py", "Pipfile"].some((name) => named(`${source}/${name}`) || named(project === "." ? name : `${project}/${name}`) || named(name));
  },
  topic,
};
