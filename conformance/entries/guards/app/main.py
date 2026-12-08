from fastapi import Depends, FastAPI

from app.routes import router

app = FastAPI()


def check_login():
    return True


app.include_router(router, dependencies=[Depends(check_login)])
