; FastAPI (Starlette) redirects, as tree-sitter queries over Python (framework contract 2, `http.redirects`): a
; RedirectResponse built with where it sends the client, first or as url=. Core reads a literal path and matches it to
; an entry, and a route's name given to url_for or url_path_for as a literal (@redirect.name) to the route of that name;
; anything else is a path built at run time, counted with its place. With status_code 302 or 303 (as a
; number or a status name) the client follows it with GET; otherwise (Starlette's default is 307, which keeps the
; method) the method is not set.
((call
   function: [(identifier) (attribute)] @_class
   arguments: (argument_list . [(string) (identifier) (attribute) (call) (binary_operator) (subscript) (conditional_expression) (concatenated_string)] @redirect.path)) @redirect
 (#match? @_class "(^|[.])RedirectResponse$"))
((call
   function: [(identifier) (attribute)] @_class
   arguments: (argument_list (keyword_argument name: (identifier) @_key value: (_) @redirect.path))) @redirect
 (#match? @_class "(^|[.])RedirectResponse$")
 (#eq? @_key "url"))
((call
   function: [(identifier) (attribute)] @_class
   arguments: (argument_list . (call function: (attribute attribute: (identifier) @_by) arguments: (argument_list . (string) @redirect.name)))) @redirect
 (#match? @_class "(^|[.])RedirectResponse$")
 (#any-of? @_by "url_for" "url_path_for"))
((call
   function: [(identifier) (attribute)] @_class
   arguments: (argument_list (keyword_argument name: (identifier) @_key value: (call function: (attribute attribute: (identifier) @_by) arguments: (argument_list . (string) @redirect.name))))) @redirect
 (#match? @_class "(^|[.])RedirectResponse$")
 (#eq? @_key "url")
 (#any-of? @_by "url_for" "url_path_for"))
((call
   function: [(identifier) (attribute)] @_class
   arguments: (argument_list (keyword_argument name: (identifier) @_status value: [(integer) (attribute)] @_code))) @redirect
 (#match? @_class "(^|[.])RedirectResponse$")
 (#eq? @_status "status_code")
 (#match? @_code "^(30[23]|([A-Za-z_][A-Za-z0-9_]*[.])?HTTP_30[23]_[A-Z_]+)$")
 (#set! redirect.method "GET"))
