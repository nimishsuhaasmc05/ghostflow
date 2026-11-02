"""security_remediation_composite_constraints_and_rls

Revision ID: 66b2a24af313
Revises: 657e89d41037
Create Date: 2026-11-01 14:48:38.283703

Priority 1: Enable & Force Row Level Security (RLS) on all 8 application tables with auth.uid() policies.
Priority 2: Composite ownership constraints (projects uq, scans composite FK, scan_comparisons composite FKs).
Priority 3: Automatic user provisioning trigger on auth.users for profiles and user_preferences.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '66b2a24af313'
down_revision: Union[str, Sequence[str], None] = '657e89d41037'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


TABLES = [
    "profiles",
    "user_preferences",
    "projects",
    "scans",
    "findings",
    "root_causes",
    "scan_graphs",
    "scan_comparisons",
]


def upgrade() -> None:
    # -------------------------------------------------------------------------
    # Priority 2: Composite Ownership Integrity Constraints
    # -------------------------------------------------------------------------
    # Drop superseded single-column foreign keys
    op.drop_constraint('fk_scans_project_id_projects', 'scans', type_='foreignkey')
    op.drop_constraint('fk_scan_comparisons_base_scan_id_scans', 'scan_comparisons', type_='foreignkey')
    op.drop_constraint('fk_scan_comparisons_target_scan_id_scans', 'scan_comparisons', type_='foreignkey')

    # Add Unique Constraints required for composite foreign key references
    op.create_unique_constraint('uq_projects_id_user_id', 'projects', ['id', 'user_id'])
    op.create_unique_constraint('uq_scans_id_project_user', 'scans', ['id', 'project_id', 'user_id'])

    # Add Composite Foreign Keys guaranteeing cross-tenant isolation
    op.create_foreign_key(
        'fk_scans_project_user',
        'scans',
        'projects',
        ['project_id', 'user_id'],
        ['id', 'user_id'],
        ondelete='CASCADE',
    )
    op.create_foreign_key(
        'fk_comparisons_base_scan_project_user',
        'scan_comparisons',
        'scans',
        ['base_scan_id', 'project_id', 'user_id'],
        ['id', 'project_id', 'user_id'],
        ondelete='CASCADE',
    )
    op.create_foreign_key(
        'fk_comparisons_target_scan_project_user',
        'scan_comparisons',
        'scans',
        ['target_scan_id', 'project_id', 'user_id'],
        ['id', 'project_id', 'user_id'],
        ondelete='CASCADE',
    )

    # -------------------------------------------------------------------------
    # Priority 1: PostgreSQL Row Level Security (RLS)
    # -------------------------------------------------------------------------
    for tbl in TABLES:
        op.execute(f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;")
        op.execute(f"ALTER TABLE public.{tbl} FORCE ROW LEVEL SECURITY;")

    # Policies for direct user-owned tables
    op.execute("""
        CREATE POLICY profiles_authenticated_access ON public.profiles
        FOR ALL TO authenticated
        USING (id = auth.uid())
        WITH CHECK (id = auth.uid());
    """)
    op.execute("""
        CREATE POLICY user_preferences_authenticated_access ON public.user_preferences
        FOR ALL TO authenticated
        USING (user_id = auth.uid())
        WITH CHECK (user_id = auth.uid());
    """)
    op.execute("""
        CREATE POLICY projects_authenticated_access ON public.projects
        FOR ALL TO authenticated
        USING (user_id = auth.uid())
        WITH CHECK (user_id = auth.uid());
    """)
    op.execute("""
        CREATE POLICY scans_authenticated_access ON public.scans
        FOR ALL TO authenticated
        USING (user_id = auth.uid())
        WITH CHECK (user_id = auth.uid());
    """)
    op.execute("""
        CREATE POLICY scan_comparisons_authenticated_access ON public.scan_comparisons
        FOR ALL TO authenticated
        USING (user_id = auth.uid())
        WITH CHECK (user_id = auth.uid());
    """)

    # Policies for child tables (verifying ownership through parent scans table)
    op.execute("""
        CREATE POLICY findings_authenticated_access ON public.findings
        FOR ALL TO authenticated
        USING (EXISTS (
            SELECT 1 FROM public.scans s WHERE s.id = findings.scan_id AND s.user_id = auth.uid()
        ))
        WITH CHECK (EXISTS (
            SELECT 1 FROM public.scans s WHERE s.id = findings.scan_id AND s.user_id = auth.uid()
        ));
    """)
    op.execute("""
        CREATE POLICY root_causes_authenticated_access ON public.root_causes
        FOR ALL TO authenticated
        USING (EXISTS (
            SELECT 1 FROM public.scans s WHERE s.id = root_causes.scan_id AND s.user_id = auth.uid()
        ))
        WITH CHECK (EXISTS (
            SELECT 1 FROM public.scans s WHERE s.id = root_causes.scan_id AND s.user_id = auth.uid()
        ));
    """)
    op.execute("""
        CREATE POLICY scan_graphs_authenticated_access ON public.scan_graphs
        FOR ALL TO authenticated
        USING (EXISTS (
            SELECT 1 FROM public.scans s WHERE s.id = scan_graphs.scan_id AND s.user_id = auth.uid()
        ))
        WITH CHECK (EXISTS (
            SELECT 1 FROM public.scans s WHERE s.id = scan_graphs.scan_id AND s.user_id = auth.uid()
        ));
    """)

    # -------------------------------------------------------------------------
    # Priority 3: Automatic User Provisioning Trigger on auth.users
    # -------------------------------------------------------------------------
    op.execute("""
        CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
        RETURNS TRIGGER
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $$
        DECLARE
          v_full_name text;
          v_avatar_url text;
        BEGIN
          IF NEW.raw_user_meta_data IS NOT NULL THEN
            v_full_name := NEW.raw_user_meta_data->>'full_name';
            v_avatar_url := NEW.raw_user_meta_data->>'avatar_url';
          END IF;

          INSERT INTO public.profiles (id, email, full_name, avatar_url, created_at, updated_at)
          VALUES (
            NEW.id,
            COALESCE(NEW.email, ''),
            v_full_name,
            v_avatar_url,
            NOW(),
            NOW()
          )
          ON CONFLICT (id) DO UPDATE
          SET email = EXCLUDED.email,
              full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
              avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
              updated_at = NOW();

          INSERT INTO public.user_preferences (id, user_id, theme, default_scan_mode, enable_ai_advisory, auto_detect_openapi, created_at, updated_at)
          VALUES (
            gen_random_uuid(),
            NEW.id,
            'system',
            'deep',
            FALSE,
            TRUE,
            NOW(),
            NOW()
          )
          ON CONFLICT (user_id) DO NOTHING;

          RETURN NEW;
        END;
        $$;
    """)

    op.execute("REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC;")
    op.execute("GRANT EXECUTE ON FUNCTION public.handle_new_auth_user() TO supabase_auth_admin, postgres;")

    op.execute("""
        DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
        CREATE TRIGGER on_auth_user_created
          AFTER INSERT ON auth.users
          FOR EACH ROW
          EXECUTE FUNCTION public.handle_new_auth_user();
    """)


def downgrade() -> None:
    # -------------------------------------------------------------------------
    # Revert Priority 3: Trigger & Function
    # -------------------------------------------------------------------------
    op.execute("DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;")
    op.execute("DROP FUNCTION IF EXISTS public.handle_new_auth_user();")

    # -------------------------------------------------------------------------
    # Revert Priority 1: Policies & RLS
    # -------------------------------------------------------------------------
    op.execute("DROP POLICY IF EXISTS scan_graphs_authenticated_access ON public.scan_graphs;")
    op.execute("DROP POLICY IF EXISTS root_causes_authenticated_access ON public.root_causes;")
    op.execute("DROP POLICY IF EXISTS findings_authenticated_access ON public.findings;")
    op.execute("DROP POLICY IF EXISTS scan_comparisons_authenticated_access ON public.scan_comparisons;")
    op.execute("DROP POLICY IF EXISTS scans_authenticated_access ON public.scans;")
    op.execute("DROP POLICY IF EXISTS projects_authenticated_access ON public.projects;")
    op.execute("DROP POLICY IF EXISTS user_preferences_authenticated_access ON public.user_preferences;")
    op.execute("DROP POLICY IF EXISTS profiles_authenticated_access ON public.profiles;")

    for tbl in TABLES:
        op.execute(f"ALTER TABLE public.{tbl} NO FORCE ROW LEVEL SECURITY;")
        op.execute(f"ALTER TABLE public.{tbl} DISABLE ROW LEVEL SECURITY;")

    # -------------------------------------------------------------------------
    # Revert Priority 2: Composite Constraints
    # -------------------------------------------------------------------------
    op.drop_constraint('fk_comparisons_target_scan_project_user', 'scan_comparisons', type_='foreignkey')
    op.drop_constraint('fk_comparisons_base_scan_project_user', 'scan_comparisons', type_='foreignkey')
    op.drop_constraint('fk_scans_project_user', 'scans', type_='foreignkey')

    op.drop_constraint('uq_scans_id_project_user', 'scans', type_='unique')
    op.drop_constraint('uq_projects_id_user_id', 'projects', type_='unique')

    # Restore original single-column foreign keys
    op.create_foreign_key(
        'fk_scan_comparisons_target_scan_id_scans',
        'scan_comparisons',
        'scans',
        ['target_scan_id'],
        ['id'],
        ondelete='CASCADE',
    )
    op.create_foreign_key(
        'fk_scan_comparisons_base_scan_id_scans',
        'scan_comparisons',
        'scans',
        ['base_scan_id'],
        ['id'],
        ondelete='CASCADE',
    )
    op.create_foreign_key(
        'fk_scans_project_id_projects',
        'scans',
        'projects',
        ['project_id'],
        ['id'],
        ondelete='CASCADE',
    )
