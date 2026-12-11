\set ON_ERROR_STOP on
\prompt 'Read-only role password: ' reader_password
CREATE ROLE pitchflow_reader LOGIN PASSWORD :'reader_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
REVOKE ALL ON DATABASE pitchflow_release FROM PUBLIC;
GRANT CONNECT ON DATABASE pitchflow_release TO pitchflow_reader;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA kbo_approved TO pitchflow_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA kbo_approved TO pitchflow_reader;
ALTER ROLE pitchflow_reader SET default_transaction_read_only = on;
