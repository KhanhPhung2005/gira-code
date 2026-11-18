"""Package the connected GIRA dashboard from compiled local sources."""

import json
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
BASE_VSIX = ROOT / "gira-0.2.0.vsix"
OUTPUT = ROOT.parent / "outputs" / "gira-0.2.4-inspector.vsix"


def main() -> None:
    package = json.loads((EXTENSION / "package.json").read_text(encoding="utf-8"))
    if package["version"] != "0.2.4":
        raise ValueError("Expected extension version 0.2.4")
    if not (EXTENSION / "out" / "extension.js").is_file():
        raise FileNotFoundError("Compile extension before packaging")
    if not (EXTENSION / "dist" / "extension.html").is_file():
        raise FileNotFoundError("Build frontend extension dashboard before packaging")
    with zipfile.ZipFile(BASE_VSIX) as old:
        manifest = old.read("extension.vsixmanifest").decode("utf-8")
        content_types = old.read("[Content_Types].xml")
    manifest = manifest.replace('Version="0.2.0"', 'Version="0.2.4"')
    manifest = manifest.replace(
        "Git-based defect prediction with VS Code integration (Local-First)",
        "Local Git and Python analysis with a connected VS Code dashboard",
    )
    if 'Version="0.2.4"' not in manifest:
        raise ValueError("VSIX manifest version was not updated")
    # package.nls.json holds the (English) command titles and setting descriptions (%key% in package.json).
    files = [EXTENSION / "package.json", EXTENSION / "README.md", *sorted(EXTENSION.glob("package.nls*.json"))]
    for directory in ("out", "dist", "media", "fixtures", "src"):
        files.extend(path for path in (EXTENSION / directory).rglob("*") if path.is_file())
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUTPUT, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr("extension.vsixmanifest", manifest)
        bundle.writestr("[Content_Types].xml", content_types)
        for file in sorted(files):
            bundle.write(file, "extension/" + file.relative_to(EXTENSION).as_posix())
    with zipfile.ZipFile(OUTPUT) as result:
        result.testzip()
        packed = json.loads(result.read("extension/package.json"))
        assert packed["version"] == "0.2.4"
        names = set(result.namelist())
        assert "extension/package.nls.json" in names, "missing package.nls.json"
    print(OUTPUT)


if __name__ == "__main__":
    main()
