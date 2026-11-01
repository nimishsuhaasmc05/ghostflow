import os
import sys
from pathlib import Path

# Provide standard signing key for tests if not explicitly set
os.environ.setdefault("GHOSTFLOW_SIGNING_KEY", "ghostflow_test_signing_key_1234567890_abcdef")

# Add project root and backend/scanner to sys.path so tests run cleanly
ROOT = Path(__file__).resolve().parent.parent
SCANNER = ROOT / "backend" / "scanner"

for p in [str(ROOT), str(SCANNER)]:
    if p not in sys.path:
        sys.path.insert(0, p)
