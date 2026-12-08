from fastapi import FastAPI

from app import settings
from app.routes import admin, users

app = FastAPI()
app.include_router(users.router, prefix="/v1")
app.include_router(admin.router, prefix=settings.API_PREFIX)
