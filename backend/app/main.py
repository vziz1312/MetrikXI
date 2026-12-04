from fastapi import FastAPI

app = FastAPI(title="MetrikXI API")


@app.get("/health")
def health():
    return {"status": "ok"}
