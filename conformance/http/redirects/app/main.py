from fastapi import FastAPI
from fastapi.responses import RedirectResponse

app = FastAPI()


@app.get("/home")
def show_home():
    return {}


@app.get("/go")
def go_home():
    return RedirectResponse(url="/home", status_code=303)


@app.get("/away")
def go_anywhere(target: str):
    return RedirectResponse(url=target, status_code=302)
