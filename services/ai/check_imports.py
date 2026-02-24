
import sys

packages = [
    ("httpx", "httpx"),
    ("dotenv", "python-dotenv"),
    ("fastapi", "fastapi"),
    ("loguru", "loguru"),
    ("sqlalchemy", "sqlalchemy"),
    ("pydantic", "pydantic"),
    ("uvicorn", "uvicorn"),
]

missing = []
for mod, pkg in packages:
    try:
        __import__(mod)
        print(f"  OK  {pkg}")
    except ImportError:
        print(f"  MISSING  {pkg}  <-- needs: pip install {pkg}")
        missing.append(pkg)

if missing:
    print(f"\nRun this to fix:\n  pip install {' '.join(missing)}")
else:
    print("\nAll packages OK — the crash is something else.")
    print("Run: python src/main.py   to see the real error")