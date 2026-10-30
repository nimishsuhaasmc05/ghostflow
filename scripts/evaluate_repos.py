"""Evaluate GhostFlow against in-tree fixture suites, measuring findings across rules.

This script scans existing benchmark fixtures committed in the `fixtures/` directory:
- evaluation-suite: comprehensive benchmark fixture with intentional contract defects
- ecommerce-app: retail scenario fixture
- cloud-platform-portal: cloud portal fixture
- independent-telehealth-portal: healthcare contract fixture
- unfamiliar-project-test: generic synthetic project fixture

All analysis is local, offline, and read-only.
"""
from pathlib import Path
from ghostflow.analyzer import scan_project

REPOS = [
    "fixtures/evaluation-suite",
    "fixtures/ecommerce-app",
    "fixtures/cloud-platform-portal",
    "fixtures/independent-telehealth-portal",
    "fixtures/unfamiliar-project-test",
]

def main() -> None:
    for r in REPOS:
        p = Path(r).resolve()
        if not p.is_dir():
            print(f"[SKIPPED] Fixture directory not found: {p}")
            continue

        res = scan_project(str(p))
        print(f"=== Repository: {r} ===")
        print(f"Frontend calls: {res.get('frontend_calls', 0)}, Backend routes: {res.get('backend_routes', 0)}")
        findings = res.get("findings", [])
        print(f"Total findings: {len(findings)}")

        by_rule: dict[str, int] = {}
        for f in findings:
            rid = f["rule_id"]
            by_rule[rid] = by_rule.get(rid, 0) + 1
        print("Findings by rule:", by_rule)
        for f in findings:
            print(f"  - [{f['rule_id']}] ({f.get('category')}): {f['title']} | {f['message']}")
        print()

if __name__ == "__main__":
    main()

