from fastapi import FastAPI

app = FastAPI()


@app.middleware("http")
async def timing(request, call_next):
    return await call_next(request)


@app.get("/items")
def list_items():
    return []
