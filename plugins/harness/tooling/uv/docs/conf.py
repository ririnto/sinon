"""Configure public Python API documentation."""

from pathlib import Path

try:
    import tomllib
except ModuleNotFoundError:
    import tomli as tomllib

with (Path(__file__).resolve().parents[1] / "pyproject.toml").open("rb") as manifest:
    project = tomllib.load(manifest)["project"]["name"]
extensions = ["sphinx.ext.autodoc", "sphinx.ext.napoleon"]
nitpicky = True
