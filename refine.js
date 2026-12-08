/**
 * What the queries cannot say: string values, router prefixes joined through `include_router` across files, and
 * the guards a router applies to all its routes. Everything is read from literals, as the Python plugin reads them
 * (`project.stringValue`); a prefix written as a name is `{name}` (and the route's `http.pathPrefix`); any other value
 * built at run time is `<dynamic>`.
 */

/** A route path as written in `file`: a literal, `path="..."`, nothing (`""`), or `<dynamic>`. */
function routePath(project, file, text) {
  if (text === undefined) return "";
  const keyword = /^(\w+)\s*=\s*([\s\S]*)$/.exec(text);
  if (keyword) return keyword[1] === "path" ? (project.stringValue(file, keyword[2]) ?? "<dynamic>") : "";
  return project.stringValue(file, text) ?? "<dynamic>";
}

const ROUTERS = String.raw`
((assignment
   left: (identifier) @name
   right: (call function: [(identifier) (attribute)] @class arguments: (argument_list) @args)) @router
 (#match? @class "(FastAPI|APIRouter)$"))
`;

const KEYWORDS = String.raw`
(keyword_argument name: (identifier) @key value: (_) @value) @keyword
`;

const GUARDS = String.raw`
((call function: (identifier) @_depends arguments: (argument_list . [(identifier) (attribute)] @guard))
 (#any-of? @_depends "Depends" "Security"))
; A dependency built by a factory (Depends(require(Perm.X))): the factory is what the route names.
((call function: (identifier) @_depends arguments: (argument_list . (call function: [(identifier) (attribute)] @guard)))
 (#any-of? @_depends "Depends" "Security"))
`;

// A dependency written as a call (`Depends(token_request_body(Model))`): FastAPI runs what the call returns.
const CALLED_GUARDS = String.raw`
((call function: (identifier) @_depends arguments: (argument_list . (call function: [(identifier) (attribute)] @guard)))
 (#any-of? @_depends "Depends" "Security"))
`;

const DECORATED = String.raw`
(decorated_definition
  (decorator (call function: (attribute object: [(identifier) (attribute)] @object))) @decorator) @definition
`;

const INCLUDES = String.raw`
((call
   function: (attribute object: [(identifier) (attribute)] @parent attribute: (identifier) @_method)
   arguments: (argument_list . [(identifier) (attribute)] @child) @args) @include
 (#eq? @_method "include_router"))
`;

// A router class of the project's own (`class UserAPIRouter(APIRouter)` whose __init__ passes dependencies=[Depends(x)]).
const ROUTER_CLASSES = String.raw`
(class_definition name: (identifier) @name superclasses: (argument_list) @bases body: (block) @body) @class
`;

// A name bound to a subscript (`CurrentUser = Annotated[User, Depends(get_current_user)]`): an alias a parameter's type may name.
const ALIASES = String.raw`
(assignment left: (identifier) @name right: (subscript) @value) @alias
`;

/** The names written as parameter types (`user: CurrentUser`, `db: deps.SessionDep`). */
function annotationNames(params) {
  return [...new Set([...params.matchAll(/:\s*([A-Za-z_][\w.]*)/g)].map((match) => match[1]))];
}

const PARAMETERS = String.raw`
(function_definition name: (identifier) @name parameters: (parameters) @params) @function
`;

// Methods a Pydantic model's decorator makes a validator: FastAPI runs them as it reads the request, before the route.
const VALIDATORS = String.raw`
(class_definition name: (identifier) @class body: (block (decorated_definition (decorator) @decorator definition: (function_definition name: (identifier) @method))))
`;
const VALIDATOR = /^@\s*(?:[\w.]+\.)?(?:field_validator|validator|model_validator|root_validator)\b/;
/** What FastAPI runs a model's validator as, in the contract's `kind`: not a guard, a check of the body it reads. */
const VALIDATOR_KIND = "validator of the request body";

const at = (range) => `${range.start.line}:${range.start.col}`;
const within = (outer, inner) =>
  (outer.start.line < inner.start.line || (outer.start.line === inner.start.line && outer.start.col <= inner.start.col)) &&
  (outer.end.line > inner.end.line || (outer.end.line === inner.end.line && outer.end.col >= inner.end.col));

/** `prefix` and `dependencies` written as keywords inside an argument list. */
function keywords(project, file, args) {
  const out = { prefix: null, guards: [] };
  for (const match of project.matches(file, KEYWORDS)) {
    const keyword = match.keyword?.[0];
    if (!keyword || !within(args.range, keyword.range)) continue;
    const key = match.key[0].text;
    const value = match.value[0];
    // A prefix written as a name (settings.API_PREFIX) stays that name, in braces: a test naming it reaches the route.
    // A bare name bound once at the module's top level to a string (`prefix = "/recipes"`, the Python plugin's texts) is
    // that string.
    const bound = (project.scan(file)?.texts ?? []).find((one) => one.in === null && one.name === value.text.trim());
    const literal = project.stringValue(file, value.text) ?? (bound ? project.stringValue(file, bound.text) : null);
    if (key === "prefix") out.prefix = literal ?? (/^[A-Za-z_][\w.]*$/.test(value.text.trim()) ? `{${value.text.trim()}}` : "<dynamic>");
    if (key === "dependencies") {
      for (const guard of project.matches(file, GUARDS)) if (within(value.range, guard.guard[0].range)) out.guards.push(guard.guard[0].text);
    }
  }
  return out;
}

export function refine(entries, project) {
  // Routers and apps by file and name: their own prefix and guards.
  const routers = new Map();
  const routerOf = (file, name) => routers.get(file)?.get(name) ?? null;
  // Router subclasses: the guards their body names hold for every router made from them.
  const routerClasses = new Map();
  for (const file of project.files) {
    if (!/APIRouter/.test(project.text(file) ?? "")) continue;
    for (const match of project.matches(file, ROUTER_CLASSES)) {
      if (!/(^|[\s,(.])APIRouter\b/.test(match.bases[0].text)) continue;
      const guards = project.matches(file, GUARDS).filter((guard) => within(match.body[0].range, guard.guard[0].range)).map((guard) => ({ text: guard.guard[0].text, file }));
      if (guards.length) routerClasses.set(match.name[0].text, guards);
    }
  }
  for (const file of project.files) {
    const text = project.text(file) ?? "";
    if (!/APIRouter|FastAPI/.test(text)) continue;
    for (const match of project.matches(file, ROUTERS)) {
      const name = match.name[0].text;
      const own = keywords(project, file, match.args[0]);
      const app = /FastAPI$/.test(match.class[0].text);
      if (!routers.has(file)) routers.set(file, new Map());
      const inherited = routerClasses.get(match.class[0].text.split(".").at(-1)) ?? [];
      routers.get(file).set(name, { file, name, app, prefix: app ? "" : (own.prefix ?? ""), guards: [...inherited, ...own.guards.map((text) => ({ text, file }))], mounts: [] });
    }
  }

  // A name in a file, followed through imports to the router it is.
  const resolve = (file, written, depth = 0) => {
    const local = routerOf(file, written);
    if (local || depth > 6) return local;
    const [head, ...rest] = written.split(".");
    const imports = project.scan(file)?.imports ?? [];
    const imported = imports.find((item) => item.local === head);
    if (!imported) return null;
    if (rest.length === 0 && imported.name && imported.name !== "*") {
      const target = project.importedFile(file, imported.module);
      return target ? resolve(target, imported.name, depth + 1) : null;
    }
    if (rest.length === 1) {
      // `from . import shared`: the module is the dots plus the name (`.shared`), not `..shared`.
      const module = imported.name ? `${imported.module}${/^\.+$/.test(imported.module) ? "" : "."}${imported.name}` : imported.module;
      const target = project.importedFile(file, module) ?? project.importedFile(file, imported.module);
      return target ? resolve(target, rest[0], depth + 1) : null;
    }
    return null;
  };

  // include_router(child, prefix=..., dependencies=[...]): where each router is mounted.
  for (const file of project.files) {
    if (!(project.text(file) ?? "").includes("include_router")) continue;
    for (const match of project.matches(file, INCLUDES)) {
      const parent = resolve(file, match.parent[0].text);
      const child = resolve(file, match.child[0].text);
      if (!parent || !child) continue;
      const own = keywords(project, file, match.args[0]);
      child.mounts.push({ parent, prefix: own.prefix ?? "", guards: own.guards.map((text) => ({ text, file })) });
    }
  }
  // The full prefix and inherited guards of a router: its first mount chain up to an app.
  const mounted = (router, seen = new Set()) => {
    if (router.app || seen.has(router)) return { prefix: "", guards: [], app: router.app };
    seen.add(router);
    const mount = router.mounts[0];
    if (!mount) return { prefix: "", guards: [], app: false };
    const above = mounted(mount.parent, seen);
    return { prefix: above.prefix + (mount.parent.app ? "" : mount.parent.prefix) + mount.prefix, guards: [...above.guards, ...mount.guards, ...(mount.parent.app ? [] : mount.parent.guards)], app: above.app };
  };

  // Dependencies' own dependencies: a Depends(x) anywhere in a function's parameters (a default or inside
  // Annotated[...]) runs before it. Found through imports, as routers are; only top-level functions are followed.
  const functions = new Map();
  const functionsOf = (file) => {
    if (!functions.has(file)) {
      const guards = project.matches(file, GUARDS).map((match) => match.guard[0]);
      functions.set(file, project.matches(file, PARAMETERS).map((match) => ({
        name: match.name[0].text, range: match.function[0].range,
        needs: [...guards.filter((guard) => within(match.params[0].range, guard.range)).map((guard) => ({ text: guard.text, file })),
          // A dependency factory (`def require(perm): return Depends(RequirePermission(perm))`): what it returns runs.
          ...(/\breturn\s+(?:Depends|Security)\(/.test(match.function[0].text)
            ? guards.filter((guard) => within(match.function[0].range, guard.range) && !within(match.params[0].range, guard.range)).map((guard) => ({ text: guard.text, file })) : []),
          // A parameter typed with a module-level alias of Annotated[..., Depends(x)] (`user: CurrentUser`) needs x.
          ...annotationNames(match.params[0].text).flatMap((name) => aliasAt(file, name)?.needs ?? [])],
      })));
    }
    return functions.get(file);
  };
  // `CurrentUser = Annotated[User, Depends(get_current_user)]` at a module's top level: the guards the alias carries,
  // found through imports as routers are.
  const aliases = new Map();
  const aliasesOf = (file) => {
    if (!aliases.has(file)) {
      const guards = project.matches(file, GUARDS).map((match) => match.guard[0]);
      const own = new Map();
      for (const match of project.matches(file, ALIASES)) {
        const needs = guards.filter((guard) => within(match.value[0].range, guard.range)).map((guard) => ({ text: guard.text, file }));
        if (needs.length && match.alias[0].range.start.col === 1) own.set(match.name[0].text, { needs });
      }
      aliases.set(file, own);
    }
    return aliases.get(file);
  };
  const aliasAt = (file, written, depth = 0) => {
    const [head, ...rest] = written.split(".");
    if (rest.length === 0 && aliasesOf(file).has(head)) return aliasesOf(file).get(head);
    const imported = (project.scan(file)?.imports ?? []).find((item) => item.local === head);
    if (!imported || depth > 6) return null;
    if (rest.length === 0 && imported.name && imported.name !== "*") {
      const target = project.importedFile(file, imported.module);
      return target ? aliasAt(target, imported.name, depth + 1) : null;
    }
    if (rest.length === 1) {
      // `from . import shared`: the module is the dots plus the name (`.shared`), not `..shared`.
      const module = imported.name ? `${imported.module}${/^\.+$/.test(imported.module) ? "" : "."}${imported.name}` : imported.module;
      const target = project.importedFile(file, module) ?? project.importedFile(file, imported.module);
      return target ? aliasAt(target, rest[0], depth + 1) : null;
    }
    return null;
  };
  const topLevel = (file, name) => project.scan(file)?.symbols.some((symbol) => symbol.parent === null && symbol.kind === "function" && symbol.name === name);
  const definition = (file, written, depth = 0) => {
    const [head, ...rest] = written.split(".");
    if (rest.length === 0 && topLevel(file, head)) return functionsOf(file).find((one) => one.name === head && topLevel(file, one.name)) ?? null;
    const imported = (project.scan(file)?.imports ?? []).find((item) => item.local === head);
    if (!imported || depth > 6) return null;
    if (rest.length === 0 && imported.name && imported.name !== "*") {
      const target = project.importedFile(file, imported.module);
      return target ? definition(target, imported.name, depth + 1) : null;
    }
    if (rest.length === 1) {
      // `from . import shared`: the module is the dots plus the name (`.shared`), not `..shared`.
      const module = imported.name ? `${imported.module}${/^\.+$/.test(imported.module) ? "" : "."}${imported.name}` : imported.module;
      const target = project.importedFile(file, module) ?? project.importedFile(file, imported.module);
      return target ? definition(target, rest[0], depth + 1) : null;
    }
    return null;
  };
  // The guards as written, then what each needs, level by level (at most four levels), each once.
  const withNeeds = (guards, file) => {
    const out = [];
    const seen = new Set();
    let level = guards.map((guard) => (typeof guard === "string" ? { text: guard, file } : guard));
    for (let depth = 0; level.length && depth <= 4; depth += 1) {
      const next = [];
      for (const guard of level) {
        const key = `${guard.file}\0${guard.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(guard.file === file ? guard.text : guard);
        next.push(...(definition(guard.file, guard.text)?.needs ?? []));
      }
      level = next;
    }
    return out;
  };
  // A top-level class by the name written in a file, through imports: `{ file, name }`, or null.
  const classAt = (file, written, depth = 0) => {
    const [head, ...rest] = written.split(".");
    const own = (path, name) => project.scan(path)?.symbols.some((symbol) => symbol.parent === null && symbol.kind === "class" && symbol.name === name);
    if (rest.length === 0 && own(file, head)) return { file, name: head };
    const imported = (project.scan(file)?.imports ?? []).find((item) => item.local === head);
    if (depth > 6) return null;
    if (!imported) {
      // A package that re-exports with `from .base_controllers import *`: the name from each starred module.
      if (rest.length !== 0) return null;
      for (const star of (project.scan(file)?.imports ?? []).filter((item) => item.name === "*")) {
        const target = project.importedFile(file, star.module);
        const found = target ? classAt(target, head, depth + 1) : null;
        if (found) return found;
      }
      return null;
    }
    if (rest.length === 0 && imported.name && imported.name !== "*") {
      const target = project.importedFile(file, imported.module);
      return target ? classAt(target, imported.name, depth + 1) : null;
    }
    if (rest.length === 1) {
      // `from . import shared`: the module is the dots plus the name (`.shared`), not `..shared`.
      const module = imported.name ? `${imported.module}${/^\.+$/.test(imported.module) ? "" : "."}${imported.name}` : imported.module;
      const target = project.importedFile(file, module) ?? project.importedFile(file, imported.module);
      return target ? classAt(target, rest[0], depth + 1) : null;
    }
    return null;
  };
  // A model's validators, its bases' too (a validator a base class defines runs for the subclass).
  const validatorsOf = (model, seen = new Set()) => {
    const key = `${model.file}#${model.name}`;
    if (seen.has(key) || seen.size > 8) return [];
    seen.add(key);
    const own = project.matches(model.file, VALIDATORS).filter((match) => match.class[0].text === model.name && VALIDATOR.test(match.decorator[0].text))
      .map((match) => ({ text: `${model.name}.${match.method[0].text}`, file: model.file }));
    const symbol = project.scan(model.file)?.symbols.find((one) => one.parent === null && one.kind === "class" && one.name === model.name);
    const inherited = (symbol?.bases ?? []).flatMap((base) => {
      const found = classAt(model.file, base.replace(/[[(].*$/s, ""));
      return found ? validatorsOf(found, seen) : [];
    });
    return [...own, ...inherited];
  };
  // The validators of the models a route's parameters are typed with (`todo: TodoCreate`, `Annotated[TodoCreate, Body()]`).
  const modelValidators = (entry) => {
    const handler = (project.scan(entry.file)?.symbols ?? []).filter((symbol) => symbol.kind === "function" && within(entry.range, symbol.range))
      .sort((a, b) => a.range.start.line - b.range.start.line)[0];
    const names = (handler?.params ?? []).flatMap((param) => (param.type ?? "").match(/[A-Za-z_][\w.]*/g) ?? []);
    return [...new Set(names)].flatMap((name) => {
      const model = classAt(entry.file, name);
      return model ? validatorsOf(model) : [];
    });
  };
  // Class-based routes (`@controller(router)` on a class): a class attribute `user = Depends(get_current_user)`, its
  // base classes' too, runs before each method route. Only attributes in the class body count, not a method's.
  const classGuards = (model, seen = new Set()) => {
    const key = `${model.file}#${model.name}`;
    if (seen.has(key) || seen.size > 8) return [];
    seen.add(key);
    const symbol = project.scan(model.file)?.symbols.find((one) => one.parent === null && one.kind === "class" && one.name === model.name);
    if (!symbol) return [];
    const methods = functionsOf(model.file).filter((one) => within(symbol.range, one.range));
    const own = project.matches(model.file, GUARDS).map((match) => match.guard[0])
      .filter((guard) => within(symbol.range, guard.range) && !methods.some((one) => within(one.range, guard.range)))
      .map((guard) => ({ text: guard.text, file: model.file }));
    const inherited = (symbol.bases ?? []).flatMap((base) => {
      const found = classAt(model.file, base.replace(/[[(].*$/s, ""));
      return found ? classGuards(found, seen) : [];
    });
    return [...inherited, ...own];
  };
  const methodGuards = (entry) => {
    const holder = (project.scan(entry.file)?.symbols ?? []).filter((one) => one.parent === null && one.kind === "class" && within(one.range, entry.range))[0];
    return holder ? classGuards({ file: entry.file, name: holder.name }) : [];
  };
  // A route function's own parameters, Annotated[...] ones included.
  const ownNeeds = (entry) => {
    const own = functionsOf(entry.file).filter((one) => within(entry.range, one.range)).sort((a, b) => a.range.start.line - b.range.start.line)[0];
    return own ? own.needs.map((guard) => (guard.file === entry.file ? guard.text : guard)) : [];
  };

  // The object each decorated route is registered on.
  const objects = new Map();
  for (const file of new Set(entries.filter((entry) => entry.kind === "route").map((entry) => entry.file))) {
    for (const match of project.matches(file, DECORATED)) objects.set(`${file}#${at(match.definition[0].range)}`, match.object[0].text);
  }

  // Where each guard is written as a call: what the framework runs first is what that call returns (`result`), which core
  // follows through the lang plugin's returnsRoutine.
  const calledGuards = new Map();
  const calledIn = (file) => {
    if (!calledGuards.has(file)) calledGuards.set(file, project.matches(file, CALLED_GUARDS).map((match) => match.guard[0]));
    return calledGuards.get(file);
  };
  const markCalled = (guards, entry) => guards.map((guard) => {
    if (typeof guard !== "string" && guard.kind) return guard;
    const text = typeof guard === "string" ? guard : guard.text;
    const file = typeof guard === "string" ? entry.file : guard.file;
    const called = calledIn(file).filter((node) => node.text === text);
    // On the route itself, a call within its definition; from a router or a mount, a call anywhere in that file.
    const own = file === entry.file ? called.filter((node) => within(entry.range, node.range)) : called;
    const plain = file === entry.file && project.matches(file, GUARDS).some((match) => match.guard[0].text === text && within(entry.range, match.guard[0].range) && !own.some((node) => at(node.range) === at(match.guard[0].range)));
    return (file === entry.file ? own.length : called.length) && !plain ? { text, file, result: true } : guard;
  });
  // The definition a decorated entry is on (its range holds its decorators), by name; `null` when none.
  const endpoint = (entry) => project.scan(entry.file)?.symbols.find((symbol) => at(symbol.range) === at(entry.range))?.name ?? null;
  const name = (entry) => endpoint(entry) ?? entry.kind;
  return entries.map((entry) => {
    if (entry.kind === "route") {
      const method = (entry.http?.method ?? "").toUpperCase();
      const object = objects.get(`${entry.file}#${at(entry.range)}`);
      const router = object ? resolve(entry.file, object) : null;
      const chain = router ? mounted(router) : { prefix: "", guards: [] };
      const path = routePath(project, entry.file, entry.http?.path);
      const full = path === "<dynamic>" ? "<dynamic>" : `${chain.prefix}${router && !router.app ? router.prefix : ""}${path}` || "/";
      const guards = withNeeds([...chain.guards, ...(router && !router.app ? router.guards : []), ...methodGuards(entry), ...entry.guards, ...ownNeeds(entry)], entry.file);
      // A validator of the body model the route takes runs as FastAPI reads the request: before the handler, on what it
      // takes, not as a guard (its kind says so).
      for (const validator of modelValidators(entry)) {
        if (!guards.some((guard) => (typeof guard === "string" ? guard === validator.text && validator.file === entry.file : guard.text === validator.text && guard.file === validator.file))) guards.push({ ...validator, kind: VALIDATOR_KIND });
      }
      // A route path starts with "/", so a leading "{name}" is a mount's prefix written as a name.
      const prefix = /^\{([A-Za-z_][\w.]*)\}(?=\/|$)/.exec(full)?.[1];
      // FastAPI's name of the route: `name=` as a literal, else its endpoint function's name; none for a name= built at run time.
      const named = entry.name !== undefined ? project.stringValue(entry.file, entry.name) : endpoint(entry);
      const { name: _written, ...rest } = entry;
      return { ...rest, ...(named ? { name: named } : {}), http: { method, path: full, ...(prefix ? { pathPrefix: prefix } : {}) }, label: `${method} ${full}`, guards: markCalled(guards, entry) };
    }
    const literal = project.stringValue(entry.file, entry.label);
    if (entry.kind === "middleware" && entry.handler === null) return { ...entry, label: `${literal ?? entry.label} middleware ${name(entry)}` };
    if (entry.kind === "hook" && entry.label === "lifespan") return entry;
    if (entry.kind === "hook" && literal !== null) return { ...entry, label: `on ${literal}` };
    if (entry.kind === "hook") return { ...entry, label: `exception handler ${entry.label}` };
    if (entry.kind === "tool") return { ...entry, label: `MCP tool ${name(entry)}` };
    return entry;
  });
}
