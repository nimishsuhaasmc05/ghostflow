from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

from backend.scanner.ghostflow.syntax_validator import (
    validate_file_syntax,
    validate_python_syntax,
    validate_json_syntax,
    validate_javascript_syntax,
    validate_typescript_syntax,
    validate_jsx_tsx_syntax,
    SyntaxValidationResult,
)


def test_python_syntax_validation():
    valid = "def calculate(a: int, b: int) -> int:\n    return a + b\n"
    invalid = "def calculate(a: int, b: int) -> int:\n    return a +\n"

    res_valid = validate_python_syntax(valid)
    assert res_valid.valid is True
    assert res_valid.language == "python"

    res_invalid = validate_python_syntax(invalid)
    assert res_invalid.valid is False
    assert "SyntaxError" in (res_invalid.error_message or "")


def test_json_syntax_validation():
    valid = '{"name": "ghostflow", "active": true, "count": 42}'
    invalid = '{"name": "ghostflow", "active": true, "count": }'

    assert validate_json_syntax(valid).valid is True
    res = validate_json_syntax(invalid)
    assert res.valid is False
    assert "JSONDecodeError" in (res.error_message or "")


def test_javascript_syntax_validation():
    valid = "const add = (a, b) => a + b; module.exports = { add };"
    invalid = "const add = (a, b) => a + ;"

    res_valid = validate_javascript_syntax(valid)
    assert res_valid.valid is True

    res_invalid = validate_javascript_syntax(invalid)
    assert res_invalid.valid is False


def test_jsx_syntax_validation():
    valid = "export const Button = ({ label }) => <button className=\"btn\"><span>{label}</span></button>;"
    invalid = "export const Button = ({ label }) => <button className=\"btn\"><span>{label}</button>;"

    res_valid = validate_jsx_tsx_syntax(valid, filename="Button.jsx")
    assert res_valid.valid is True

    res_invalid = validate_jsx_tsx_syntax(invalid, filename="Button.jsx")
    assert res_invalid.valid is False
    assert "TS17008" in (res_invalid.error_message or "") or "error" in (res_invalid.error_message or "").lower()


def test_typescript_syntax_validation():
    valid = "export interface User { id: string; name: string; }\nexport const u: User = { id: '1', name: 'Alice' };"
    invalid = "export interface User { id: string; name: string; }\nexport const u: User = { id: , name: 'Alice' };"

    res_valid = validate_typescript_syntax(valid, filename="user.ts")
    assert res_valid.valid is True

    res_invalid = validate_typescript_syntax(invalid, filename="user.ts")
    assert res_invalid.valid is False


def test_tsx_syntax_validation():
    valid = (
        "import React from 'react';\n"
        "interface Props { title: string; }\n"
        "export const Header: React.FC<Props> = ({ title }) => <h1><span>{title}</span></h1>;\n"
    )
    invalid = (
        "import React from 'react';\n"
        "interface Props { title: string; }\n"
        "export const Header: React.FC<Props> = ({ title }) => <h1><span>{title}</h1>;\n"
    )

    res_valid = validate_jsx_tsx_syntax(valid, filename="Header.tsx")
    assert res_valid.valid is True

    res_invalid = validate_jsx_tsx_syntax(invalid, filename="Header.tsx")
    assert res_invalid.valid is False
    assert "TS17008" in (res_invalid.error_message or "") or "error" in (res_invalid.error_message or "").lower()


def test_syntax_validator_fails_closed_when_parser_missing():
    # If Node or tsc is not found, validator must fail closed (valid=False), never pass
    with patch("backend.scanner.ghostflow.syntax_validator.find_node_executable", return_value=None):
        res = validate_javascript_syntax("const x = 1;")
        assert res.valid is False
        assert "not found" in (res.error_message or "")

    with patch("backend.scanner.ghostflow.syntax_validator.find_tsc_executable", return_value=None):
        res = validate_jsx_tsx_syntax("export const C = () => <div />;", filename="Comp.tsx")
        assert res.valid is False
        assert "not found" in (res.error_message or "")


def test_no_code_execution_during_validation():
    # Code with destructive side-effects if executed
    canary = Path("canary_executed.tmp")
    if canary.exists():
        canary.unlink()

    js_code = "const fs = require('fs'); fs.writeFileSync('canary_executed.tmp', 'executed');"
    res = validate_javascript_syntax(js_code)
    # Validation may succeed syntactically, but file MUST NOT be created
    assert not canary.exists(), "Code execution detected during JavaScript syntax validation!"


def test_validate_file_syntax_dispatcher_all_extensions():
    assert validate_file_syntax("test.py", "x = 1").valid is True
    assert validate_file_syntax("test.py", "x = ").valid is False

    assert validate_file_syntax("test.json", '{"a": 1}').valid is True
    assert validate_file_syntax("test.json", '{"a": }').valid is False

    assert validate_file_syntax("test.js", "const x = 1;").valid is True
    assert validate_file_syntax("test.js", "const x = ;").valid is False

    assert validate_file_syntax("test.jsx", "export const C = () => <div />;").valid is True
    assert validate_file_syntax("test.jsx", "export const C = () => <div>;").valid is False

    assert validate_file_syntax("test.ts", "const x: number = 1;").valid is True
    assert validate_file_syntax("test.ts", "const x: number = ;").valid is False

    assert validate_file_syntax("test.tsx", "export const C = (): JSX.Element => <div />;").valid is True
    assert validate_file_syntax("test.tsx", "export const C = (): JSX.Element => <div>;").valid is False

    assert validate_file_syntax(".env", "PORT=8000").valid is True
