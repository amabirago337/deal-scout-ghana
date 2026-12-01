UPDATE public.products p
SET attribute_axes = COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
    'slug', e.key,
    'name', initcap(replace(replace(e.key, '_', ' '), '-', ' ')),
    'values', CASE WHEN jsonb_typeof(e.value) = 'array' THEN e.value ELSE jsonb_build_array(e.value #>> '{}') END
  ) ORDER BY e.ord)
  FROM jsonb_each(p.attribute_axes) WITH ORDINALITY AS e(key, value, ord)
), '[]'::jsonb)
WHERE jsonb_typeof(p.attribute_axes) = 'object';