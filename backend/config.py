import os
from pathlib import Path


DATABASE = Path(os.getenv("DATABASE_PATH", Path(__file__).with_name("copilot.db")))
JWT_SECRET = os.getenv("JWT_SECRET", "development-only-secret")
ACCESS_MINUTES = 30
