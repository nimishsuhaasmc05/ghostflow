from .analyzer import scan_project
from .repair import (
    explain_finding,
    propose_patch,
    apply_patch,
    rollback_patch,
    validate_safe_path,
    compare_scan_findings,
    BackupManager,
    BACKUP_ID_RE,
    SAFE_AUTOFIX_RULES,
)
from .history import (
    save_scan,
    list_scans,
    get_scan,
    delete_scan,
    get_history_db_path,
    compare_reports,
    compare_historical_scans,
    SCAN_ID_RE,
)
from .openapi import (
    find_conventional_spec,
    safe_load_spec,
    extract_openapi_operations,
    cross_validate_openapi,
)
from .frontend_diagnostics import analyze_frontend_diagnostics
from .backend_diagnostics import analyze_backend_diagnostics

__all__ = [
    "scan_project",
    "explain_finding",
    "propose_patch",
    "apply_patch",
    "rollback_patch",
    "validate_safe_path",
    "compare_scan_findings",
    "BackupManager",
    "BACKUP_ID_RE",
    "SAFE_AUTOFIX_RULES",
    "save_scan",
    "list_scans",
    "get_scan",
    "delete_scan",
    "get_history_db_path",
    "compare_reports",
    "compare_historical_scans",
    "SCAN_ID_RE",
    "find_conventional_spec",
    "safe_load_spec",
    "extract_openapi_operations",
    "cross_validate_openapi",
    "analyze_frontend_diagnostics",
    "analyze_backend_diagnostics",
]


