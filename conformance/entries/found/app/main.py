from fastapi import FastAPI

app = FastAPI()


@app.get("/alpha")
def run_alpha():
    return {}


@app.post("/beta")
def run_beta():
    return {}
