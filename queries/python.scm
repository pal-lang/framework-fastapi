; FastAPI entry points, as tree-sitter queries over Python (framework contract 2).
; Captures: @entry is the entry's node; @entry.kind, .label, .handler and .guard carry its meaning, and
; @entry.http.method and @entry.http.path its HTTP part (the plugin declares `http`). refine.js unquotes
; strings, upper-cases methods and joins router prefixes.

; A route: @app.get("/path") or @router.post("") on a function.
((decorated_definition
   (decorator (call
     function: (attribute attribute: (identifier) @entry.http.method)
     arguments: (argument_list . (_) @entry.http.path)))) @entry
 (#any-of? @entry.http.method "get" "post" "put" "patch" "delete" "head" "options" "trace")
 (#set! entry.kind "route"))

; A route with no positional path: @router.get(response_model=X).
((decorated_definition
   (decorator (call
     function: (attribute attribute: (identifier) @entry.http.method)
     arguments: (argument_list)))) @entry
 (#any-of? @entry.http.method "get" "post" "put" "patch" "delete" "head" "options" "trace")
 (#set! entry.kind "route"))

; A route's name, when the decorator writes one: name="items". refine.js reads its value; without one, FastAPI names
; the route after its endpoint function.
((decorated_definition
   (decorator (call
     function: (attribute attribute: (identifier) @_verb)
     arguments: (argument_list (keyword_argument name: (identifier) @_key value: (_) @entry.name))))) @entry
 (#any-of? @_verb "get" "post" "put" "patch" "delete" "head" "options" "trace")
 (#eq? @_key "name"))

; Guards: a parameter defaulting to Depends(x) or Security(x).
((decorated_definition
   definition: (function_definition parameters: (parameters
     (default_parameter value: (call
       function: (identifier) @_depends
       arguments: (argument_list . [(identifier) @entry.guard (attribute) @entry.guard (call function: [(identifier) (attribute)] @entry.guard)])))))) @entry
 (#any-of? @_depends "Depends" "Security"))

((decorated_definition
   definition: (function_definition parameters: (parameters
     (typed_default_parameter value: (call
       function: (identifier) @_depends
       arguments: (argument_list . [(identifier) @entry.guard (attribute) @entry.guard (call function: [(identifier) (attribute)] @entry.guard)])))))) @entry
 (#any-of? @_depends "Depends" "Security"))

; Guards: dependencies=[Depends(x), ...] on the route's decorator.
((decorated_definition
   (decorator (call
     arguments: (argument_list (keyword_argument
       name: (identifier) @_key
       value: (list (call
         function: (identifier) @_depends
         arguments: (argument_list . [(identifier) @entry.guard (attribute) @entry.guard (call function: [(identifier) (attribute)] @entry.guard)])))))))) @entry
 (#eq? @_key "dependencies")
 (#any-of? @_depends "Depends" "Security"))

; Guards: dependencies=[require(Perm.X)] on the route's decorator, a helper that returns a Depends(...).
((decorated_definition
   (decorator (call
     arguments: (argument_list (keyword_argument
       name: (identifier) @_key
       value: (list (call
         function: [(identifier) (attribute)] @entry.guard))))))) @entry
 (#eq? @_key "dependencies")
 (#not-any-of? @entry.guard "Depends" "Security"))

; Middleware: app.add_middleware(Class, ...) and @app.middleware("http"). Installed on the application, it runs around
; every request the application serves (entry.http.wraps "every").
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list . [(identifier) (attribute)] @entry.handler)) @entry
 (#eq? @_method "add_middleware")
 (#set! entry.kind "middleware")
 (#set! entry.http.wraps "every"))

((decorated_definition
   (decorator (call
     function: (attribute attribute: (identifier) @_method)
     arguments: (argument_list . (string) @entry.label)))) @entry
 (#eq? @_method "middleware")
 (#set! entry.kind "middleware")
 (#set! entry.http.wraps "every"))

; Lifecycle: @app.on_event("startup"), app.add_event_handler("shutdown", fn), FastAPI(lifespan=fn).
((decorated_definition
   (decorator (call
     function: (attribute attribute: (identifier) @_method)
     arguments: (argument_list . (string) @entry.label)))) @entry
 (#eq? @_method "on_event")
 (#set! entry.kind "hook"))

((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list . (string) @entry.label . [(identifier) (attribute)] @entry.handler)) @entry
 (#eq? @_method "add_event_handler")
 (#set! entry.kind "hook"))

((call
   function: (identifier) @_class
   arguments: (argument_list (keyword_argument
     name: (identifier) @_key
     value: [(identifier) (attribute)] @entry.handler))) @entry
 (#any-of? @_class "FastAPI" "APIRouter")
 (#eq? @_key "lifespan")
 (#set! entry.kind "hook")
 (#set! entry.label "lifespan"))

; Exception handlers: @app.exception_handler(Error) and app.add_exception_handler(Error, fn).
((decorated_definition
   (decorator (call
     function: (attribute attribute: (identifier) @_method)
     arguments: (argument_list . (_) @entry.label)))) @entry
 (#eq? @_method "exception_handler")
 (#set! entry.kind "hook"))

((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list . (_) @entry.label . [(identifier) (attribute)] @entry.handler)) @entry
 (#eq? @_method "add_exception_handler")
 (#set! entry.kind "hook"))

; MCP tools mounted in the app, when written as a literal decorator: @mcp.tool() or @mcp.tool.
((decorated_definition
   (decorator [(call function: (attribute attribute: (identifier) @_method)) (attribute attribute: (identifier) @_method)])) @entry
 (#eq? @_method "tool")
 (#set! entry.kind "tool"))

; Background jobs: background_tasks.add_task(fn, ...).
((call
   function: (attribute attribute: (identifier) @_method)
   arguments: (argument_list . [(identifier) (attribute)] @entry.handler)) @entry
 (#eq? @_method "add_task")
 (#set! entry.kind "job")
 (#set! entry.label "background task"))

; Pydantic reads a model's nested `class Config` by name; FastAPI's request and response bodies are Pydantic models.
((class_definition body: (block (class_definition name: (identifier) @_name) @entry))
 (#eq? @_name "Config")
 (#set! entry.kind "config")
 (#set! entry.label "Pydantic Config"))
