from fastapi import FastAPI
from fastapi.responses import JSONResponse

app = FastAPI()


def error_page(code):
    return JSONResponse({}, status_code=code)


@app.get("/deny")
def deny():
    return JSONResponse({"error": "no"}, status_code=403)


@app.get("/deny-again")
def deny_through_helper():
    return error_page(403)
