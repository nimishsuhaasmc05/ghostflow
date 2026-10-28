import sys
from pathlib import Path

# Add project root and backend/scanner to sys.path so tests run cleanly
ROOT = Path(__file__).resolve().parent.parent
SCANNER = ROOT / "backend" / "scanner"

for p in [str(ROOT), str(SCANNER)]:
    if p not in sys.path:
        sys.path.insert(0, p)
