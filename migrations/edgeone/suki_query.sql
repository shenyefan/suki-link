-- Install as database owner. Only the server-side role may submit application SQL.
CREATE OR REPLACE FUNCTION public.suki_query(statement text, bindings jsonb)
RETURNS TABLE(records jsonb, affected bigint)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF current_user <> 'service_role' THEN
    RAISE insufficient_privilege;
  END IF;
  IF statement !~* '^(select|insert|update|delete)\y' OR position(';' in statement) > 0 THEN
    RAISE invalid_parameter_value;
  END IF;
  IF statement ~* '^select\y|\yreturning\y' THEN
    EXECUTE 'WITH result AS (' || statement || ') SELECT coalesce(jsonb_agg(result), ''[]''::jsonb) FROM result'
      INTO records USING bindings;
    affected := jsonb_array_length(records);
  ELSE
    EXECUTE statement USING bindings;
    GET DIAGNOSTICS affected = ROW_COUNT;
    records := '[]';
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION public.suki_query(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suki_query(text,jsonb) TO service_role;
