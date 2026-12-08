from fastapi import FastAPI

app = FastAPI()


@app.get("/items/new")
def new_item():
    return {}


@app.get("/items/{item_id}")
def get_item(item_id: str):
    return {}
