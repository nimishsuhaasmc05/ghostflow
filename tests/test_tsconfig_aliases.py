import json
from pathlib import Path
import pytest
from ghostflow.tsconfig_resolver import (
    TsConfigResolver,
    get_resolver,
    clear_resolver_cache,
    _strip_json_comments,
)
from ghostflow.frontend_diagnostics import analyze_frontend_diagnostics


def test_strip_json_comments():
    """Verify comment stripping for single-line, multi-line, and trailing commas."""
    jsonc = """
    {
        // Single-line comment
        "compilerOptions": {
            /* Multi-line
               comment */
            "baseUrl": ".",
            "paths": {
                "@/*": ["src/*"],
            }, // Trailing comma
        }
    }
    """
    clean = _strip_json_comments(jsonc)
    data = json.loads(clean)
    assert data["compilerOptions"]["baseUrl"] == "."
    assert data["compilerOptions"]["paths"]["@/*"] == ["src/*"]


def test_tsconfig_wildcard_alias_resolution(tmp_path: Path):
    """Verify @/* and @components/* wildcard resolution."""
    proj = tmp_path / "proj"
    proj.mkdir()
    src = proj / "src"
    src.mkdir()
    comps = src / "components"
    comps.mkdir()

    # Target files
    btn = comps / "Button.tsx"
    btn.write_text("export const Button = () => null;\nexport default Button;", encoding="utf-8")

    utils = src / "utils"
    utils.mkdir()
    helper = utils / "helper.ts"
    helper.write_text("export function help() { return 42; }", encoding="utf-8")

    # tsconfig.json
    cfg = proj / "tsconfig.json"
    cfg.write_text(json.dumps({
        "compilerOptions": {
            "baseUrl": ".",
            "paths": {
                "@/*": ["src/*"],
                "@components/*": ["src/components/*"]
            }
        }
    }), encoding="utf-8")

    resolver = TsConfigResolver(root=proj, config_file=cfg)
    assert resolver.has_aliases is True

    # Test @components/Button
    res1 = resolver.resolve_specifier("@components/Button")
    assert res1.status == "resolved"
    assert res1.target_path == btn.resolve()

    # Test @/utils/helper
    res2 = resolver.resolve_specifier("@/utils/helper")
    assert res2.status == "resolved"
    assert res2.target_path == helper.resolve()

    # Test missing file under alias
    res3 = resolver.resolve_specifier("@/utils/nonexistent")
    assert res3.status == "unresolved_alias"
    assert res3.target_path is None

    # Test third-party external package
    res4 = resolver.resolve_specifier("react")
    assert res4.status == "not_an_alias"


def test_tsconfig_extends_inheritance(tmp_path: Path):
    """Verify compilerOptions inheritance across extends."""
    proj = tmp_path / "proj"
    proj.mkdir()
    src = proj / "src"
    src.mkdir()
    (src / "theme.ts").write_text("export const theme = {};", encoding="utf-8")

    # Base config
    base_cfg = proj / "tsconfig.base.json"
    base_cfg.write_text(json.dumps({
        "compilerOptions": {
            "baseUrl": ".",
            "paths": {
                "@theme": ["src/theme.ts"]
            }
        }
    }), encoding="utf-8")

    # App config extending base
    app_cfg = proj / "tsconfig.json"
    app_cfg.write_text(json.dumps({
        "extends": "./tsconfig.base.json",
        "compilerOptions": {
            "paths": {
                "@/*": ["src/*"]
            }
        }
    }), encoding="utf-8")

    resolver = TsConfigResolver(root=proj, config_file=app_cfg)
    # Inherited path
    res1 = resolver.resolve_specifier("@theme")
    assert res1.status == "resolved"
    assert res1.target_path == (src / "theme.ts").resolve()

    # Child path
    res2 = resolver.resolve_specifier("@/theme")
    assert res2.status == "resolved"


def test_frontend_diagnostics_unresolved_alias_reporting(tmp_path: Path):
    """Verify FE001 is reported with issue_type='unresolved_alias' for broken alias."""
    clear_resolver_cache()
    proj = tmp_path / "proj"
    fe = proj / "frontend" / "src"
    fe.mkdir(parents=True)

    # tsconfig
    (proj / "frontend" / "tsconfig.json").write_text(json.dumps({
        "compilerOptions": {
            "baseUrl": ".",
            "paths": {
                "@/*": ["src/*"]
            }
        }
    }), encoding="utf-8")

    # File importing valid alias and invalid alias
    app_file = fe / "App.tsx"
    app_file.write_text("""
import React from 'react';
import { Card } from '@/components/MissingCard';
import { Button } from './Button';
    """, encoding="utf-8")

    (fe / "Button.tsx").write_text("export const Button = () => null;", encoding="utf-8")

    findings = analyze_frontend_diagnostics(proj)
    # React and Button should not have FE001
    # MissingCard matches @/* alias and is missing -> FE001 unresolved_alias
    alias_finding = next((f for f in findings if f.rule_id == "FE001" and "@/components/MissingCard" in f.title), None)
    assert alias_finding is not None
    assert alias_finding.details.get("issue_type") == "unresolved_alias"
    assert "matches path alias" in alias_finding.message


def test_tsconfig_path_traversal_boundary_security(tmp_path: Path):
    """Verify alias resolving outside project root boundary is rejected."""
    outside_dir = tmp_path / "outside"
    outside_dir.mkdir()
    secret = outside_dir / "secret.ts"
    secret.write_text("export const SECRET = 123;", encoding="utf-8")

    proj = tmp_path / "proj"
    proj.mkdir()
    cfg = proj / "tsconfig.json"
    cfg.write_text(json.dumps({
        "compilerOptions": {
            "baseUrl": ".",
            "paths": {
                "@outside/*": ["../outside/*"]
            }
        }
    }), encoding="utf-8")

    resolver = TsConfigResolver(root=proj, config_file=cfg)
    res = resolver.resolve_specifier("@outside/secret")
    # Must NOT resolve outside project root boundary!
    assert res.status != "resolved"


def test_frontend_diagnostics_aliased_export_checking(tmp_path: Path):
    """Verify FE002 and FE003 export verification on targets resolved via tsconfig path alias."""
    clear_resolver_cache()
    proj = tmp_path / "proj"
    fe = proj / "frontend" / "src"
    fe.mkdir(parents=True)

    (proj / "frontend" / "tsconfig.json").write_text(json.dumps({
        "compilerOptions": {
            "baseUrl": ".",
            "paths": {
                "@/*": ["src/*"]
            }
        }
    }), encoding="utf-8")

    # Module with only named export 'validExport', no default
    (fe / "module.ts").write_text("export const validExport = 100;", encoding="utf-8")

    # Importer requesting missing named export 'invalidExport' and missing default export 'Def'
    importer = fe / "Consumer.tsx"
    importer.write_text("""
import Def, { validExport, invalidExport } from '@/module';
console.log(Def, validExport, invalidExport);
    """, encoding="utf-8")

    findings = analyze_frontend_diagnostics(proj)
    # FE002: Missing named export 'invalidExport'
    fe002 = next((f for f in findings if f.rule_id == "FE002" and "invalidExport" in f.title), None)
    assert fe002 is not None

    # FE003: Missing default export
    fe003 = next((f for f in findings if f.rule_id == "FE003" and "Missing default export" in f.title), None)
    assert fe003 is not None
