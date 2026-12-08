from fastapi import Depends, FastAPI
from pydantic import BaseModel, field_validator

app = FastAPI()


def check_login():
    return True


class Order(BaseModel):
    size: int

    @field_validator("size")
    def check_size(cls, value):
        return value


@app.post("/orders")
def run_checked(order: Order, user=Depends(check_login)):
    return order
