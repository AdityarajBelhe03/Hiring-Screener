import asyncio
import os
import sys
import json

# Add backend directory to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__))))

from dotenv import load_dotenv
load_dotenv("../.env")

from services.github_client import GitHubClient

async def test():
    client = GitHubClient()
    # Testing with a well-known active developer
    username = "tiangolo"
    print(f"Fetching GitHub signals for '{username}'...")
    try:
        res = await client.extract_signals(username)
        print("RESULT:")
        # We only print the keys and some stats to avoid flooding the console with READMEs
        summary = {k: v for k, v in res.items() if k != "recent_readmes"}
        summary["recent_readmes_count"] = len(res.get("recent_readmes", []))
        print(json.dumps(summary, indent=2, default=str))
    except Exception as e:
        print(f"Error: {e}")
        exit(1)

if __name__ == "__main__":
    asyncio.run(test())
