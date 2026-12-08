# @pal-lang/framework-fastapi

The PAL framework plugin for FastAPI. It tells `pal-cli` what FastAPI calls by itself:
routes (method and path, with router prefixes), `Depends` guards, middleware, lifecycle hooks,
exception handlers, MCP tools written as literal decorators, and background jobs.

Preinstalled with `pal-cli`. Use it on a Python source:

```toml
[[sources]]
alias = "api"
pal = "pal"
path = "app"
languages = ["python"]
frameworks = ["fastapi"]
```

`pal-cli survey` then lists the entry points, and their handlers and guards count as called.
`pal-cli docs framework/fastapi` lists what is recognised and what is not followed.

The package is plain JavaScript: `queries/python.scm` holds the tree-sitter queries
(framework contract 2, with the `http` facet), and `refine.js` joins prefixes and reads string literals.
