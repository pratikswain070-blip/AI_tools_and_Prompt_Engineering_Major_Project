#!/usr/bin/env python3
"""
Fast local codebase static analyzer for uploaded .zip archives.
Uses Python's built-in ast, zipfile, json, and re modules to extract
symbols, docstrings, HTTP routes, dependencies, and env vars in milliseconds.
"""

import ast
import json
import os
import re
import sys
import zipfile

IGNORED_DIRS = {
    "node_modules", ".git", "dist", "build", ".next", ".venv",
    "venv", "__pycache__", "coverage", ".idea", ".vscode", "target", "vendor",
}

ALLOWED_EXTS = {
    ".py", ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx",
    ".go", ".rs", ".java", ".rb", ".php", ".cs", ".sql",
    ".json", ".yaml", ".yml", ".toml", ".md", ".txt", ".env", ".example", ".sh",
}

PRIORITY_FILES = {
    "package.json", "requirements.txt", "pyproject.toml", "go.mod",
    "cargo.toml", "pom.xml", "readme.md", ".env.example", "dockerfile", "docker-compose.yml",
}

MAX_ENTRIES = 500
MAX_FILES = 45
MAX_CHARS_PER_FILE = 4000
MAX_TOTAL_CHARS = 32000

JS_ROUTE_RE = re.compile(r"(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['\"`]([^'\"`]+)['\"`]", re.I)
PY_ROUTE_RE = re.compile(r"@(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['\"]([^'\"]+)['\"]", re.I)
ENV_RE = re.compile(r"(?:process\.env\.|os\.getenv\(\s*['\"]|os\.environ\[['\"])([A-Z][A-Z0-9_]{2,})")


def is_ignored(entry_path: str) -> bool:
    norm = entry_path.replace("\\", "/")
    parts = [p for p in norm.split("/") if p]
    for p in parts[:-1]:
        if p in IGNORED_DIRS or (p.startswith(".") and p != ".env.example"):
            return True
    base = os.path.basename(norm).lower()
    if base in {"package-lock.json", "yarn.lock", "pnpm-lock.yaml"} or base.endswith(".min.js"):
        return True
    _, ext = os.path.splitext(base)
    if not ext and base not in PRIORITY_FILES:
        return True
    if ext and ext not in ALLOWED_EXTS and base not in PRIORITY_FILES:
        return True
    return False


def priority_key(name: str):
    base = os.path.basename(name).lower()
    if base in PRIORITY_FILES:
        return (0, len(name))
    lower = name.lower()
    if "route" in lower or "api" in lower:
        return (1, len(name))
    if "index" in lower or "app" in lower or "main" in lower:
        return (2, len(name))
    return (3, len(name))


def extract_python_ast(source: str):
    symbols = []
    try:
        tree = ast.parse(source)
        for node in ast.walk(tree):
            if isinstance(node, ast.ClassDef):
                doc = ast.get_docstring(node) or ""
                symbols.append(f"class {node.name}" + (f": {doc.splitlines()[0][:90]}" if doc else ""))
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                doc = ast.get_docstring(node) or ""
                args = [a.arg for a in node.args.args[:5]]
                sig = f"def {node.name}({', '.join(args)})"
                symbols.append(sig + (f" -> {doc.splitlines()[0][:80]}" if doc else ""))
    except SyntaxError:
        pass
    return symbols[:15]


def main():
    raw_bytes = sys.stdin.buffer.read()
    if not raw_bytes:
        print(json.dumps({"error": "Empty ZIP payload"}))
        sys.exit(1)

    import io
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except zipfile.BadZipFile:
        print(json.dumps({"error": "Invalid or corrupted ZIP archive."}))
        sys.exit(1)

    infos = [info for info in zf.infolist() if not info.is_dir()][:MAX_ENTRIES]
    if not infos:
        print(json.dumps({"error": "ZIP archive contains no files."}))
        sys.exit(1)

    candidates = sorted([i for i in infos if not is_ignored(i.filename)], key=lambda x: priority_key(x.filename))[:MAX_FILES]
    if not candidates:
        print(json.dumps({"error": "No readable source code or manifest files found inside the ZIP archive."}))
        sys.exit(1)

    file_list = []
    excerpts = []
    deps = set()
    routes = set()
    env_vars = set()
    ast_highlights = []
    pkg_name = ""
    total_chars = 0

    for info in candidates:
        if total_chars >= MAX_TOTAL_CHARS:
            break
        raw = zf.read(info.filename)
        if b"\x00" in raw:
            continue
        text = raw.decode("utf-8", errors="replace")
        trimmed = text[:MAX_CHARS_PER_FILE]
        total_chars += len(trimmed)
        file_list.append(info.filename)

        base = os.path.basename(info.filename).lower()
        if base == "package.json":
            try:
                pkg = json.loads(text)
                if pkg.get("name") and not pkg_name:
                    pkg_name = str(pkg["name"])
                for k in (pkg.get("dependencies") or {}):
                    deps.add(k)
                for k in (pkg.get("devDependencies") or {}):
                    deps.add(k)
            except Exception:
                pass
        elif base == "requirements.txt":
            for line in text.splitlines():
                line = line.strip()
                if line and not line.startswith("#"):
                    deps.add(re.split(r"[=<>!~;\[]", line)[0].strip())

        for m in JS_ROUTE_RE.finditer(trimmed):
            routes.add(f"{m.group(1).upper()} {m.group(2)}")
        for m in PY_ROUTE_RE.finditer(trimmed):
            routes.add(f"{m.group(1).upper()} {m.group(2)}")
        for m in ENV_RE.finditer(trimmed):
            env_vars.add(m.group(1))

        if info.filename.endswith(".py"):
            syms = extract_python_ast(text)
            if syms:
                ast_highlights.append(f"{info.filename}: " + "; ".join(syms[:8]))

        excerpts.append(f"=== FILE: {info.filename} ===\n{trimmed}")

    if ast_highlights:
        excerpts.insert(0, "=== PYTHON AST SYMBOLS ===\n" + "\n".join(ast_highlights))

    print(json.dumps({
        "pkgName": pkg_name,
        "totalEntries": len(infos),
        "fileList": file_list,
        "detectedDeps": sorted(deps),
        "detectedRoutes": sorted(routes),
        "detectedEnvVars": sorted(env_vars),
        "excerpts": excerpts,
    }))


if __name__ == "__main__":
    main()
