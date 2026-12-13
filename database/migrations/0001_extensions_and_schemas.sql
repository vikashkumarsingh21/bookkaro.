-- 0001_extensions_and_schemas.sql
-- Milestone 2: Core extensions, controlled schemas, and base role grants.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS bookkaro;
CREATE SCHEMA IF NOT EXISTS bookkaro_public;

-- Prevent direct unauthenticated/browser access to private domain tables by default.
REVOKE ALL ON SCHEMA bookkaro FROM PUBLIC;
GRANT USAGE ON SCHEMA bookkaro TO authenticated, service_role;

REVOKE ALL ON SCHEMA bookkaro_public FROM PUBLIC;
GRANT USAGE ON SCHEMA bookkaro_public TO anon, authenticated, service_role;
