import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildMapping, entryPoints, loadWorkspace, templateFacts } from "@pal-lang/cli";

const FILES = {
  "pal.toml": '[[sources]]\nalias = "api"\npal = "pal"\npath = "app"\nlanguages = ["python"]\nframeworks = ["fastapi"]\n',
  "pal/": "",
  "app/__init__.py": "",
  "app/routes/__init__.py": "",
  "app/gates.py": ["from typing import Annotated", "from fastapi import Depends", "", "def require_owner():", "    return True", "", "def require_login():", "    return True", "", "def current_user(token=Depends(read_token)):", "    return {}", "", "def read_token():", "    return ''", "", "def audit():", "    return None", "", "def unused():", "    return None", "", "CurrentUser = Annotated[dict, Depends(current_user)]", ""].join("\n"),
  "app/main.py": [
    "from fastapi import Depends, FastAPI",
    "from app.gates import require_login",
    "from app.models import ItemIn",
    "from app.routes import admin, items",
    "from app.routes.users import router as users_router",
    "",
    "class AuthMiddleware:",
    "    pass",
    "",
    "async def lifespan(app):",
    "    yield",
    "",
    "def stop():",
    "    return None",
    "",
    "app = FastAPI(title='x', lifespan=lifespan)",
    "app.add_middleware(AuthMiddleware, option=1)",
    "app.add_event_handler(\"shutdown\", stop)",
    "app.include_router(users_router, prefix=\"/v1\", dependencies=[Depends(require_login)])",
    "app.include_router(items.router)",
    "app.include_router(admin.router, prefix=settings.API_PREFIX)",
    "",
    "@app.middleware(\"http\")",
    "async def timing(request, call_next):",
    "    return await call_next(request)",
    "",
    "@app.on_event(\"startup\")",
    "async def boot():",
    "    return None",
    "",
    "@app.exception_handler(ValueError)",
    "async def bad_value(request, exc):",
    "    return None",
    "",
    "@app.post(\"/items\")",
    "def create_item(item: ItemIn):",
    "    return item",
    "",
    "@app.get(\"/health\")",
    "def health():",
    "    return {}",
    "",
    "@app.get(f\"/x/{1}\")",
    "def dynamic():",
    "    return {}",
    "",
  ].join("\n"),
  "app/routes/users.py": [
    "from fastapi import APIRouter, Depends",
    "from app.gates import audit, current_user, require_owner",
    "",
    "router = APIRouter(prefix=\"/users\", dependencies=[Depends(require_owner)])",
    "",
    "@router.get(\"\", name=\"users\")",
    "def list_users(user=Depends(current_user)):",
    "    return []",
    "",
    "@router.post(",
    "    \"/{user_id}\",",
    "    dependencies=[Depends(audit)],",
    "    name=USER_ROUTE,",
    ")",
    "def update_user(user_id: str):",
    "    return None",
    "",
  ].join("\n"),
  "app/routes/admin.py": ["from fastapi import APIRouter", "", "router = APIRouter(prefix=\"/admin\")", "", "@router.get(\"/stats\")", "def stats():", "    return {}", ""].join("\n"),
  "app/routes/items.py": [
    "from typing import Annotated",
    "from fastapi import APIRouter, BackgroundTasks, Depends",
    "from app import gates",
    "",
    "router = APIRouter(prefix=\"/items\")",
    "sub = APIRouter(prefix=\"/sub\")",
    "",
    "def notify(item_id):",
    "    return None",
    "",
    "@router.delete(\"/{item_id}\")",
    "def delete_item(item_id: str, background_tasks: BackgroundTasks, _: dict = Depends(gates.require_owner)):",
    "    background_tasks.add_task(notify, item_id)",
    "",
    "@sub.get(\"/a\")",
    "def sub_a(user: Annotated[dict, Depends(gates.current_user)]):",
    "    return None",
    "",
    "@sub.get(\"/b\")",
    "def sub_b(user: gates.CurrentUser, admin: AdminDep):",
    "    return None",
    "",
    "AdminDep = Annotated[dict, Depends(gates.require_owner)]",
    "",
    "router.include_router(sub)",
    "",
  ].join("\n"),
  "app/models.py": ["from pydantic import BaseModel, field_validator", "", "class UserOut(BaseModel):", "    name: str", "", "    class Config:", "        orm_mode = True", "",
    "class Named(BaseModel):", "    name: str", "", "    @field_validator(\"name\")", "    @classmethod", "    def check_name(cls, value):", "        return value", "",
    "class ItemIn(Named):", "    size: int", "", "    @field_validator(\"size\")", "    def check_size(cls, value):", "        return value", ""].join("\n"),
  "app/tools.py": ["from mcp.server.fastmcp import FastMCP", "", "mcp = FastMCP('x')", "", "@mcp.tool(annotations={})", "def lookup(name):", "    return name", ""].join("\n"),
};

async function project(t) {
  const root = mkdtempSync(join(tmpdir(), "pal-fastapi-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(FILES)) {
    if (path.endsWith("/")) { mkdirSync(join(root, path), { recursive: true }); continue; }
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const workspace = await loadWorkspace(root);
  assert.deepEqual(workspace.diagnostics, []);
  return entryPoints(buildMapping(workspace));
}

const ref = (symbol) => symbol ? `${symbol.file.replace(/^app\//, "")}#${symbol.id}` : null;

test("routes join router and include prefixes across files, with every guard and the body model's validators, a base class's too", async (t) => {
  const { entries, warnings } = await project(t);
  assert.deepEqual(warnings, []);
  const routes = entries.filter(({ kind }) => kind === "route").map((entry) => [entry.label, ref(entry.handler), entry.guards.map(ref)]);
  assert.deepEqual(routes, [
    ["POST /items", "main.py#create_item", ["models.py#ItemIn.check_size", "models.py#Named.check_name"]],
    ["GET /health", "main.py#health", []],
    ["GET <dynamic>", "main.py#dynamic", []],
    ["GET {settings.API_PREFIX}/admin/stats", "routes/admin.py#stats", []],
    ["DELETE /items/{item_id}", "routes/items.py#delete_item", ["gates.py#require_owner"]],
    ["GET /items/sub/a", "routes/items.py#sub_a", ["gates.py#current_user", "gates.py#read_token"]],
    ["GET /items/sub/b", "routes/items.py#sub_b", ["gates.py#current_user", "gates.py#require_owner", "gates.py#read_token"]],
    ["GET /v1/users", "routes/users.py#list_users", ["gates.py#require_login", "gates.py#require_owner", "gates.py#current_user", "gates.py#read_token"]],
    ["POST /v1/users/{user_id}", "routes/users.py#update_user", ["gates.py#require_login", "gates.py#require_owner", "gates.py#audit"]],
  ]);
  // A body model's validators run first with their kind: checks of what the handler takes, not guards (plan 057/008 W5).
  const create = entries.find(({ label }) => label === "POST /items");
  assert.deepEqual(create.checks.map((check) => [ref(check), check.kind]), [["models.py#ItemIn.check_size", "validator of the request body"], ["models.py#Named.check_name", "validator of the request body"]]);
  assert.equal(entries.find(({ label }) => label === "GET /v1/users").checks, undefined);
  const route = entries.find(({ label }) => label === "GET /v1/users");
  assert.deepEqual([route.http.method, route.http.path, route.framework], ["GET", "/v1/users", "fastapi"]);
  // A prefix written as a name is kept as that name, for a test that requests it.
  const named = entries.find(({ label }) => label.endsWith("/admin/stats"));
  assert.deepEqual([named.http.path, named.http.pathPrefix], ["{settings.API_PREFIX}/admin/stats", "settings.API_PREFIX"]);
});

test("middleware, lifecycle hooks, exception handlers, tools and background jobs", async (t) => {
  const { entries } = await project(t);
  assert.deepEqual(entries.filter(({ kind }) => kind !== "route" && kind !== "config").map((entry) => [entry.kind, entry.label, ref(entry.handler)]), [
    ["hook", "lifespan", "main.py#lifespan"],
    ["middleware", "AuthMiddleware", "main.py#AuthMiddleware"],
    ["hook", "on shutdown", "main.py#stop"],
    ["middleware", "http middleware timing", "main.py#timing"],
    ["hook", "on startup", "main.py#boot"],
    ["hook", "exception handler ValueError", "main.py#bad_value"],
    ["job", "background task", "routes/items.py#notify"],
    ["tool", "MCP tool lookup", "tools.py#lookup"],
  ]);
  // Middleware runs around every request of the application: the entry says so (framework contract, http.wraps).
  assert.deepEqual(entries.filter(({ kind }) => kind === "middleware").map((entry) => entry.http?.wraps), ["every", "every"]);
  assert.ok(entries.filter(({ kind }) => kind !== "middleware").every((entry) => entry.http?.wraps === undefined));
});

test("a route's name: name= as a literal, else its endpoint function's; none for one built at run time; other entries have none", async (t) => {
  const { entries } = await project(t);
  assert.deepEqual(entries.filter(({ kind }) => kind === "route").map((entry) => [entry.label, entry.name]), [
    ["POST /items", "create_item"],
    ["GET /health", "health"],
    ["GET <dynamic>", "dynamic"],
    ["GET {settings.API_PREFIX}/admin/stats", "stats"],
    ["DELETE /items/{item_id}", "delete_item"],
    ["GET /items/sub/a", "sub_a"],
    ["GET /items/sub/b", "sub_b"],
    ["GET /v1/users", "users"],
    ["POST /v1/users/{user_id}", undefined],
  ]);
  assert.ok(entries.filter(({ kind }) => kind !== "route").every((entry) => entry.name === undefined));
});

test("a Pydantic model's nested Config is a config entry: read by name, never unreferenced", async (t) => {
  const { entries } = await project(t);
  assert.deepEqual(entries.filter(({ kind }) => kind === "config").map((entry) => [entry.label, ref(entry.handler)]), [["Pydantic Config", "models.py#UserOut.Config"]]);
});

test("detectUse reads the manifest inside the source folder, beside it, or at the repository root", async () => {
  const { default: plugin } = await import("../index.js");
  const files = (found) => ({ read: (path) => found[path] ?? null });
  const manifest = '[project]\ndependencies = ["fastapi[standard]>=0.1"]\n';
  assert.equal(plugin.detectUse(files({ "backend/pyproject.toml": manifest }), "backend"), true);
  assert.equal(plugin.detectUse(files({ "backend/pyproject.toml": manifest }), "backend/app"), true);
  assert.equal(plugin.detectUse(files({ "pyproject.toml": manifest }), "backend/app"), true);
  assert.equal(plugin.detectUse(files({ "backend/pyproject.toml": '[project]\ndependencies = ["flask"]\n' }), "backend"), false);
});

test("a guard written as a call is the routine its factory returns; request members and returned error responses are reported", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pal-fastapi-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    "pal.toml": '[[sources]]\nalias = "api"\npal = "pal"\npath = "app"\nlanguages = ["python"]\nframeworks = ["fastapi"]\n',
    "pal/": "",
    "app/__init__.py": "",
    "app/main.py": [
      "from fastapi import Depends, FastAPI", "from fastapi.responses import JSONResponse", "", "app = FastAPI()", "", "",
      "def body_of(model):", "    async def dependency(request):", "        return model", "", "    return dependency", "", "",
      "def plain():", "    return True", "", "",
      "@app.post(\"/exchange\")", "def exchange(body=Depends(body_of(dict)), ok=Depends(plain)):", "    return JSONResponse({}, status_code=400)", "", "",
      "@app.get(\"/fine\")", "def fine():", "    return JSONResponse({}, status_code=200)", "",
    ].join("\n"),
  };
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith("/")) { mkdirSync(join(root, path), { recursive: true }); continue; }
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const workspace = await loadWorkspace(root);
  assert.deepEqual(workspace.diagnostics, []);
  const { entries } = entryPoints(buildMapping(workspace));
  const exchange = entries.find(({ label }) => label === "POST /exchange");
  // Depends(body_of(dict)) runs what body_of returns, its inner `dependency`; Depends(plain) runs plain itself.
  assert.deepEqual(exchange.guards.map(ref), ["main.py#body_of.dependency", "main.py#plain"]);
  const fastapi = workspace.frameworks.get("api")[0];
  assert.deepEqual(fastapi.spec.http.requestMembers, ["get", "post", "put", "patch", "delete", "head", "options"]);
  assert.match(fastapi.refusals.python, /@refusal/);
});

test("redirects: a literal path is matched to its entry (GET on a 302 or 303), a URL built at run time is counted with its place", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pal-fastapi-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    "pal.toml": '[[sources]]\nalias = "api"\npal = "pal"\npath = "app"\nlanguages = ["python"]\nframeworks = ["fastapi"]\ntemplates = []\n',
    "pal/": "",
    "app/__init__.py": "",
    "app/main.py": [
      "from fastapi import FastAPI, status", "from fastapi.responses import RedirectResponse", "", "app = FastAPI()", "", "",
      "@app.get(\"/home\")", "def home():", "    return {}", "", "",
      "@app.post(\"/home\")", "def save():", "    return RedirectResponse(url=\"/home\", status_code=status.HTTP_303_SEE_OTHER)", "", "",
      "@app.get(\"/old\")", "def old():", "    return RedirectResponse(\"/home\")", "", "",
      "@app.get(\"/away\")", "def away(target: str):", "    return RedirectResponse(url=target, status_code=302)", "",
    ].join("\n"),
  };
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith("/")) { mkdirSync(join(root, path), { recursive: true }); continue; }
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const workspace = await loadWorkspace(root);
  assert.deepEqual(workspace.diagnostics, []);
  const { redirects } = templateFacts(buildMapping(workspace));
  assert.deepEqual(redirects.map((one) => [one.in, one.line, one.method, one.path, one.built ?? false, one.entries.map((key) => key.split(" ").slice(1).join(" "))]), [
    ["save", 14, "GET", "/home", false, ["GET /home"]],
    ["old", 19, null, "/home", false, ["GET /home", "POST /home"]],
    ["away", 24, "GET", "target", true, []],
  ]);
});

test("route order: of two routes of one router that match a path, the one declared first is the link; other methods stay apart", async (t) => {
  const { default: plugin } = await import("../index.js");
  assert.equal(plugin.http.matchOrder, "declared");
  const root = mkdtempSync(join(tmpdir(), "pal-fastapi-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    "pal.toml": '[[sources]]\nalias = "api"\npal = "pal"\npath = "app"\nlanguages = ["python"]\nframeworks = ["fastapi"]\ntemplates = []\n',
    "pal/": "",
    "app/__init__.py": "",
    "app/main.py": [
      "from fastapi import FastAPI", "from fastapi.responses import RedirectResponse", "", "app = FastAPI()", "", "",
      "@app.get(\"/items/new\")", "def new_item():", "    return {}", "", "",
      "@app.get(\"/items/{item_id}\")", "def get_item(item_id: str):", "    return {}", "", "",
      "@app.get(\"/go\")", "def go():", "    return RedirectResponse(url=\"/items/new\", status_code=303)", "",
    ].join("\n"),
  };
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith("/")) { mkdirSync(join(root, path), { recursive: true }); continue; }
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const workspace = await loadWorkspace(root);
  const { redirects } = templateFacts(buildMapping(workspace));
  const [link] = redirects;
  assert.deepEqual(link.entries.map((key) => key.split(" ").slice(1).join(" ")), ["GET /items/new"]);
  assert.deepEqual(link.over.map((key) => key.split(" ").slice(1).join(" ")), ["GET /items/{item_id}"]);
});
