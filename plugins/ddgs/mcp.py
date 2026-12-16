# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "ddgs[mcp]>=9.16.1",
#   "pip-system-certs",
# ]
# ///

import os
import shutil
import sys


def main() -> None:
    if sys.argv[1:] == ["--serve"]:
        script_dir = os.path.dirname(os.path.realpath(__file__))
        sys.path[:] = [
            path for path in sys.path if os.path.realpath(path) != script_dir
        ]

        import asyncio

        from ddgs.api_server.mcp import mcp

        asyncio.run(mcp.run_stdio_async())
    else:
        ddgs = shutil.which("ddgs")
        if ddgs is not None:
            os.execv(ddgs, ["ddgs", "mcp"])

        script = os.path.abspath(__file__)
        os.execvp("uv", ["uv", "run", "--system-certs", "--script", script, "--serve"])


if __name__ == "__main__":
    main()
