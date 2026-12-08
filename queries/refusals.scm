; FastAPI (Starlette) error responses the code returns, as tree-sitter queries over Python (framework contract 2,
; `http.refusals`): a response class built with a status of 400 or more, written as a number or a named status constant.
((return_statement
   (call
     function: [(identifier) (attribute)] @_class
     arguments: (argument_list (keyword_argument name: (identifier) @_key value: [(integer) (attribute)] @_status)))) @refusal
 (#match? @_class "(^|[.])(Response|JSONResponse|HTMLResponse|PlainTextResponse|ORJSONResponse|UJSONResponse|TemplateResponse)$")
 (#eq? @_key "status_code")
 (#match? @_status "^([45][0-9][0-9]|([A-Za-z_][A-Za-z0-9_]*[.])?HTTP_[45][0-9][0-9]_[A-Z_]+)$"))
