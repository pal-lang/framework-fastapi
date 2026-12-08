from fastapi import FastAPI

app = FastAPI()
PART = "built"


@app.get("/items")
def list_items():
    return []


@app.post("/items")
def add_item():
    return {}


@app.get(f"/items/{PART}")
def built_item():
    return {}
