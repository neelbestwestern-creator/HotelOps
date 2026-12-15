"""Scan tracked content without printing any suspected secret values.

This is a narrow, deterministic safeguard, not a full security review.
"""

from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
GIT = shutil.which("git") or "C:/Program Files/Git/cmd/git.exe"
PATTERNS = {
    "private key": rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----",
    "GitHub token": rb"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b",
    "AWS access key": rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
    "Slack token": rb"\bxox[baprs]-[0-9A-Za-z-]{20,}\b",
}
FORBIDDEN = {".sqlite", ".sqlite3", ".db", ".pem", ".key", ".p12"}


def findings(name, data):
    results = []
    if Path(name).suffix.lower() in FORBIDDEN or Path(name).name == ".env":
        results.append("private runtime file")
    for label, pattern in PATTERNS.items():
        if re.search(pattern, data):
            results.append(label)
    return results


def main():
    assert findings("sample.txt", b"ghp_" + b"a" * 36) == ["GitHub token"]
    assert findings(".env.example", b"PASSWORD=replace-me") == []
    paths = subprocess.check_output([GIT, "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    errors = []
    for name in filter(None, paths):
        path = ROOT / name
        if path.is_file():
            errors.extend(f"{name}: {label}" for label in findings(name, path.read_bytes()))
    if errors:
        raise SystemExit("Repository hygiene check failed:\n" + "\n".join(errors))
    print("Tracked-file secret-pattern and private-runtime-file checks passed.")


if __name__ == "__main__":
    main()
