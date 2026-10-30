"""Scan 5 unfamiliar real-world GitHub repositories with GhostFlow and analyze findings.

NOTE: Evaluating external repositories requires initial network access to clone them.
Cloned repositories should be stored in a directory (default: `../external_repos/`)
outside the GhostFlow codebase. This script performs read-only static analysis and
does not modify, mutate, or execute any target repository code.

Repository Sources:
1. repo1: https://github.com/hcp-uw/react-fastapi-starter-template
2. repo2: https://github.com/Hardvan/FARM-FastAPI-React-MongoDB-Blog-App
3. repo3: https://github.com/sajanv88/full_stack_fastapi_react_template
4. repo4: https://github.com/testdrivenio/fastapi-react
5. repo5: https://github.com/rovirmani/react-vite-fastapi-starter
"""
from pathlib import Path
import sys
from ghostflow.analyzer import scan_project

REPOS = [
    ("repo1: hcp-uw/react-fastapi-starter-template", "https://github.com/hcp-uw/react-fastapi-starter-template", Path("../external_repos/repo1")),
    ("repo2: Hardvan/FARM-FastAPI-React-MongoDB-Blog-App", "https://github.com/Hardvan/FARM-FastAPI-React-MongoDB-Blog-App", Path("../external_repos/repo2")),
    ("repo3: sajanv88/full_stack_fastapi_react_template", "https://github.com/sajanv88/full_stack_fastapi_react_template", Path("../external_repos/repo3")),
    ("repo4: testdrivenio/fastapi-react", "https://github.com/testdrivenio/fastapi-react", Path("../external_repos/repo4")),
    ("repo5: rovirmani/react-vite-fastapi-starter", "https://github.com/rovirmani/react-vite-fastapi-starter", Path("../external_repos/repo5")),
]

def main() -> None:
    for label, clone_url, rel_path in REPOS:
        resolved_p = rel_path.resolve()
        print("=" * 60)
        print(f"Repository: {label}")
        print(f"Clone URL:  {clone_url}")
        print(f"Local Path: {resolved_p}")

        if not resolved_p.is_dir():
            print(f"[SKIPPED] Local directory does not exist.")
            print(f"To clone (requires network access): git clone {clone_url} {resolved_p}")
            print()
            continue

        try:
            res = scan_project(str(resolved_p), allowed_roots=[resolved_p, resolved_p.parent])
            print(f"Frontend calls: {res.get('frontend_calls')}")
            print(f"Backend routes: {res.get('backend_routes')}")
            findings = res.get("findings", [])
            print(f"Total findings: {len(findings)}")

            by_rule: dict[str, int] = {}
            for f in findings:
                rid = f["rule_id"]
                by_rule[rid] = by_rule.get(rid, 0) + 1
            print("Findings by rule:", by_rule)
            for f in findings:
                print(f"  [{f['rule_id']}] ({f.get('category')}): {f['title']}")
                print(f"    Message:  {f['message']}")
                print(f"    Evidence: {[e.get('file') + ':' + str(e.get('line')) for e in f.get('evidence', [])]}")
                print(f"    Details:  {f.get('details')}")
        except Exception as exc:
            print(f"Scan failed with error: {exc}", file=sys.stderr)
            import traceback
            traceback.print_exc()
        print()

if __name__ == "__main__":
    main()
