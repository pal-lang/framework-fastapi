from fastapi import FastAPI

app = FastAPI()


@app.get("/alpha", name="alpha")
def run_alpha():
    return {}


@app.post("/beta", name="beta")
def run_beta():
    return {}
