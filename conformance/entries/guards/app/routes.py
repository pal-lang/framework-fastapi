from fastapi import APIRouter, Depends

router = APIRouter()


def check_owner():
    return True


@router.get("/guarded")
def run_guarded(user=Depends(check_owner)):
    return {}


@router.get("/open")
def run_open():
    return {}
