from fastapi import FastAPI, Request
from fastapi.responses import RedirectResponse

app = FastAPI()


@app.get("/home", name="home")
def show_home():
    return {}


@app.post("/home")
def go_home_by_name(request: Request):
    return RedirectResponse(url=request.url_for("home"), status_code=303)
