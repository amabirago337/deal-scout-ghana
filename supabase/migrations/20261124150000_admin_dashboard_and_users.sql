BEGIN;

CREATE FUNCTION public.admin_list_users(page_offset integer, page_limit integer, email_query text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF page_offset IS NULL OR page_offset < 0 OR page_limit IS NULL OR page_limit NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'invalid pagination' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH matching AS (
      SELECT u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at
      FROM auth.users u
      WHERE coalesce(email_query, '') = '' OR strpos(lower(u.email), lower(email_query)) > 0
    ), page AS (
      SELECT * FROM matching ORDER BY created_at DESC, id LIMIT page_limit OFFSET page_offset
    )
    SELECT jsonb_build_object(
      'total', (SELECT count(*) FROM matching),
      'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', u.id, 'email', coalesce(u.email, ''), 'created_at', u.created_at,
        'last_sign_in_at', u.last_sign_in_at, 'email_confirmed', u.email_confirmed_at IS NOT NULL,
        'roles', coalesce((SELECT jsonb_agg(r.role) FROM public.user_roles r WHERE r.user_id = u.id), '[]'::jsonb),
        'alerts_count', (SELECT count(*) FROM public.price_alerts a WHERE a.user_id = u.id)
      ) ORDER BY u.created_at DESC, u.id) FROM page u), '[]'::jsonb)
    )
  );
END;
$$;

CREATE FUNCTION public.admin_dashboard_alerts()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'active', (SELECT count(*) FROM public.price_alerts WHERE active),
    'recent', coalesce((
      SELECT jsonb_agg(to_jsonb(recent) ORDER BY recent.created_at DESC, recent.id)
      FROM (
        SELECT a.id, a.target_price_ghs, a.created_at, a.product_id,
          CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('name', p.name, 'slug', p.slug) END AS products
        FROM public.price_alerts a LEFT JOIN public.products p ON p.id = a.product_id
        ORDER BY a.created_at DESC, a.id LIMIT 5
      ) recent
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_users(integer, integer, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_dashboard_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(integer, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_alerts() TO authenticated;

COMMIT;
