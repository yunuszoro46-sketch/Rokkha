"""
Fetch the rain and river outlook of all districts and keep it in MongoDB, where the hosted backend reads it.

The hosted server shares its internet address with many others, and Open-Meteo often refuses it (HTTP 429), so
.github/workflows/outlook-refresh.yml runs this from a GitHub runner.

Usage (from the Backend folder):  python scripts/refresh_outlook.py
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import Database  # noqa: E402
from app.modules.outlook import service  # noqa: E402


async def main() -> int:
    await Database.connect()
    try:
        if not await service.refresh_country():
            print(f"Not refreshed: {service._failure.get('reason')}")
            return 1
        print("Saved:", service._country["body"]["counts"])
        return 0
    finally:
        await Database.disconnect()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
