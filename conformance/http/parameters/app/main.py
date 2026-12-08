from fastapi import FastAPI

app = FastAPI()


@app.get("/items/{item_id}")
def get_item(item_id: str):
    return {}


@app.get("/tags/new")
def new_tag():
    return {}
