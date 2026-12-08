# framework/fastapi: what PAL sees FastAPI call

The FastAPI plugin lists what FastAPI calls by itself, so routes and their guards are not
unused code. Add it with frameworks = ["fastapi"] on a Python [[sources]] table. FastAPI serves
HTTP: the plugin declares the http facet, so its routes have a method and a path, and tests,
templates and redirects that request them are linked.

RIGHT   frameworks = ["fastapi"]   then pal-cli survey lists ENTRY POINTS with their guards
WRONG   reading every route function as a root no code calls

Recognised, from literals only:

- routes: @app.<verb>(path) and @router.<verb>(path) on a function, for get, post, put, patch,
  delete, head, options and trace. The path joins the router's APIRouter(prefix=...) and every
  include_router(..., prefix=...) up to the app, across files through imports. A route's name is
  FastAPI's: name="..." as a literal, else its endpoint function's name (a name= built at run time
  gives none).
- guards: Depends(x) or Security(x) in a route's parameters (a default, Annotated[...], or a type
  alias of one such as CurrentUser = Annotated[User, Depends(get_current_user)]), in its
  dependencies=[...], in APIRouter(dependencies=[...]), in a subclass of APIRouter whose body names
  them (its routers carry them), and in include_router(..., dependencies=[...]);
  Depends(factory(...)) names the factory (require(Perm.X) runs require; its arguments are not
  read), marked as written as a call: when the factory returns a routine it defines by name, that
  routine is the guard (token_request_body.dependency); then each guard's own Depends(...)
  parameters, through imports, up to four levels: RUNS FIRST lists what the route names, then what
  those need.
- test requests: a test calling get, post, put, patch, delete, head or options with a literal
  path requests that route (client.post("/api/x"), also on what a method returns:
  self.build_client().post(...)); no other call does, and a test's request by the route's name
  (app.url_path_for("x")) is not followed.
- returned errors: return JSONResponse(...), HTMLResponse, PlainTextResponse, Response,
  ORJSONResponse, UJSONResponse or templates.TemplateResponse with status_code= a number or a
  status.HTTP_ name of 400 or more: survey counts them as "returns an error" beside the refusals.
- validators: the field_validator, validator and model_validator methods of the Pydantic models a
  route's parameters are typed with, and of their base classes, listed after the guards with the
  kind "validator of the request body": they run as FastAPI reads the request, before the route,
  and survey counts them on the entry, not as guards.
- route order: matchOrder "declared": of two routes of one router that match a path
  (/items/new and /items/{item_id}), the one declared first serves it, as Starlette tries them.
- middleware: app.add_middleware(Class, ...) and @app.middleware("http"), each marked as run around
  every request of the application (survey: "and every request, through <middleware>").
- lifecycle: @app.on_event("startup"), app.add_event_handler(...), FastAPI(lifespan=fn), and
  exception handlers (@app.exception_handler(Error), app.add_exception_handler(Error, fn)).
- MCP tools written as a literal @<server>.tool(...) decorator, and background jobs passed to
  background_tasks.add_task(fn, ...).
- redirects: RedirectResponse(url) or RedirectResponse(url=...): a literal path is matched to its
  entry (the flow view's NEXT ENTRIES), and request.url_for("name") or app.url_path_for("name")
  with a literal name to the route of that name; status_code 302 or 303 makes the client follow it
  with GET; a URL built at run time (a variable, an f-string starting with a value) is counted, not
  followed.
- Pydantic's nested class Config in a model: Pydantic reads it by name, so survey counts it as a
  config entry and never as unreferenced code.

Not followed: an error page returned through the project's own routine (name it in [survey]
refusals), a status set on a response after it is built, a path or prefix built at run time (shown
as <dynamic>), what a factory's
arguments choose, a class or method used as a dependency (its own needs are not read),
routes added with add_api_route or api_route, a router mounted in more than one place (its first
mount is used), sub-applications mounted with app.mount, MCP resources, and access rules a
middleware applies by path. To add the project's own patterns, copy this package into
.pal/plugins/framework/<new id>/, change its id, and name the new id in frameworks in place of
fastapi (pal-cli docs plugins/framework).
