-- Retain existing offers and enforce vendor profile and offer identity validation.
CREATE OR REPLACE FUNCTION public.vendor_validate_profile(p_name text,p_email text,p_phone text,p_location text,p_website_url text,p_map_url text,p_logo_url text) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF p_name IS NULL OR p_location IS NULL OR p_phone IS NULL OR length(trim(p_name)) NOT BETWEEN 2 AND 160 OR length(trim(p_location)) NOT BETWEEN 1 AND 160 OR length(trim(p_phone)) NOT BETWEEN 3 AND 60 OR
 p_email IS NULL OR length(p_email)>254 OR trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
 RAISE EXCEPTION 'Enter a business name, valid email, phone and city' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY[p_website_url,p_map_url,p_logo_url]) url WHERE coalesce(url,'')<>'' AND (length(url)>2048 OR url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$')) THEN
 RAISE EXCEPTION 'URLs must use http or https' USING ERRCODE='22023'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.vendor_update_profile(p_vendor_id uuid,p_name text,p_email text,p_phone text,p_location text,p_region text,p_district text,p_landmark text,p_website_url text,p_map_url text,p_logo_url text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(true);
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=p_vendor_id AND user_id=u AND status='active' AND role='owner') THEN RAISE EXCEPTION 'Not your business' USING ERRCODE='42501'; END IF;
 PERFORM public.vendor_validate_profile(p_name,p_email,p_phone,p_location,p_website_url,p_map_url,p_logo_url);
 IF length(coalesce(p_region,''))>160 OR length(coalesce(p_district,''))>160 OR length(coalesce(p_landmark,''))>300 THEN RAISE EXCEPTION 'Region, district or landmark is too long' USING ERRCODE='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(71412026);
 IF EXISTS(SELECT 1 FROM public.vendors WHERE id<>p_vendor_id AND lower(regexp_replace(name,'[^a-zA-Z0-9]','','g'))=lower(regexp_replace(trim(p_name),'[^a-zA-Z0-9]','','g'))) THEN RAISE EXCEPTION 'A matching business exists. Choose a distinct business name.' USING ERRCODE='23505'; END IF;
 UPDATE public.vendors SET name=trim(p_name),email=lower(trim(p_email)),phone=trim(p_phone),location=trim(p_location),region=nullif(trim(p_region),''),district=nullif(trim(p_district),''),landmark=nullif(trim(p_landmark),''),website_url=nullif(p_website_url,''),map_url=nullif(p_map_url,''),logo_url=nullif(p_logo_url,'') WHERE id=p_vendor_id;
END $$;

CREATE OR REPLACE FUNCTION public.vendor_validate_price() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 -- Preserve trusted administrative/import behavior; apply vendor validation to caller-owned writes.
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE user_id=auth.uid() AND vendor_id=NEW.vendor_id AND status='active') THEN RAISE EXCEPTION 'Not your listing' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (NEW.vendor_id IS DISTINCT FROM OLD.vendor_id OR NEW.product_id IS DISTINCT FROM OLD.product_id OR NEW.variant_id IS DISTINCT FROM OLD.variant_id OR NEW.id IS DISTINCT FROM OLD.id) THEN RAISE EXCEPTION 'Listing identity cannot be changed' USING ERRCODE='42501'; END IF;
 IF NEW.price_ghs IS NULL OR NEW.price_ghs<=0 OR NEW.price_ghs::text IN ('NaN','Infinity','-Infinity') OR NEW.product_url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$' OR length(NEW.product_url)>2048 THEN RAISE EXCEPTION 'Enter a positive price and http/https listing URL' USING ERRCODE='22023'; END IF;
 IF NEW.variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.variants WHERE id=NEW.variant_id AND product_id=NEW.product_id) THEN RAISE EXCEPTION 'Variant must belong to selected product' USING ERRCODE='22023'; END IF;
 IF TG_OP='INSERT' AND NEW.variant_id IS NULL AND EXISTS(SELECT 1 FROM public.variants WHERE product_id=NEW.product_id) THEN RAISE EXCEPTION 'Select a product variant' USING ERRCODE='22023'; END IF;
 IF TG_OP='INSERT' AND NEW.variant_id IS NULL THEN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.vendor_id::text||NEW.product_id::text,0));
 IF EXISTS(SELECT 1 FROM public.prices WHERE vendor_id=NEW.vendor_id AND product_id=NEW.product_id AND variant_id IS NULL) THEN RAISE EXCEPTION 'This listing already exists; edit it instead' USING ERRCODE='23505'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.vendor_save_offer(p_vendor_id uuid,p_product_id uuid,p_variant_id uuid,p_price numeric,p_url text,p_in_stock boolean,p_id uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); r uuid;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=p_vendor_id AND user_id=u AND status='active') THEN RAISE EXCEPTION 'Not your listing' USING ERRCODE='42501'; END IF;
 IF p_price IS NULL OR p_price<=0 OR p_price::text IN ('NaN','Infinity','-Infinity') OR p_url IS NULL OR p_url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$' OR p_in_stock IS NULL THEN RAISE EXCEPTION 'Invalid listing' USING ERRCODE='22023'; END IF;
 IF p_variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.variants WHERE id=p_variant_id AND product_id=p_product_id) THEN RAISE EXCEPTION 'Variant must belong to selected product' USING ERRCODE='22023'; END IF;
 IF p_id IS NOT NULL THEN
 UPDATE public.prices SET price_ghs=p_price,product_url=p_url,in_stock=p_in_stock WHERE id=p_id AND vendor_id=p_vendor_id AND product_id=p_product_id AND variant_id IS NOT DISTINCT FROM p_variant_id RETURNING id INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing not found' USING ERRCODE='42501'; END IF;
 ELSIF p_variant_id IS NOT NULL THEN
 INSERT INTO public.prices(vendor_id,product_id,variant_id,price_ghs,product_url,in_stock) VALUES(p_vendor_id,p_product_id,p_variant_id,p_price,p_url,p_in_stock)
 ON CONFLICT(variant_id,vendor_id) WHERE variant_id IS NOT NULL DO UPDATE SET price_ghs=EXCLUDED.price_ghs,product_url=EXCLUDED.product_url,in_stock=EXCLUDED.in_stock WHERE public.prices.product_id=EXCLUDED.product_id RETURNING id INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing identity does not match this product' USING ERRCODE='42501'; END IF;
 ELSE
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_vendor_id::text||p_product_id::text,0));
 SELECT id INTO r FROM public.prices WHERE vendor_id=p_vendor_id AND product_id=p_product_id AND variant_id IS NULL ORDER BY id LIMIT 1;
 IF FOUND THEN UPDATE public.prices SET price_ghs=p_price,product_url=p_url,in_stock=p_in_stock WHERE id=r;
 ELSE INSERT INTO public.prices(vendor_id,product_id,price_ghs,product_url,in_stock) VALUES(p_vendor_id,p_product_id,p_price,p_url,p_in_stock) RETURNING id INTO r; END IF;
 END IF;
 RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.vendor_create_profile(p_name text,p_email text,p_phone text,p_location text,p_region text,p_district text,p_landmark text,p_website_url text,p_map_url text,p_logo_url text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(true); v uuid; normalized text:=lower(regexp_replace(trim(p_name),'[^a-zA-Z0-9]','','g')); s text;
BEGIN
 PERFORM public.vendor_validate_profile(p_name,p_email,p_phone,p_location,p_website_url,p_map_url,p_logo_url);
 IF length(coalesce(p_region,''))>160 OR length(coalesce(p_district,''))>160 OR length(coalesce(p_landmark,''))>300 THEN RAISE EXCEPTION 'Region, district or landmark is too long' USING ERRCODE='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(71412026);
 IF EXISTS(SELECT 1 FROM public.vendors WHERE lower(regexp_replace(name,'[^a-zA-Z0-9]','','g'))=normalized OR
 (length(normalized)>=4 AND (strpos(lower(regexp_replace(name,'[^a-zA-Z0-9]','','g')),normalized)>0 OR strpos(normalized,lower(regexp_replace(name,'[^a-zA-Z0-9]','','g')))>0))) THEN
 RAISE EXCEPTION 'A matching business exists. Search and claim it instead.' USING ERRCODE='23505'; END IF;
 v:=gen_random_uuid(); s:=trim(both '-' FROM lower(regexp_replace(trim(p_name),'[^a-zA-Z0-9]+','-','g')));
 IF s='' THEN s:='vendor'; END IF;
 IF EXISTS(SELECT 1 FROM public.vendors WHERE slug=s) THEN s:=s||'-'||substr(v::text,1,8); END IF;
 INSERT INTO public.vendors(id,name,slug,email,phone,location,region,district,landmark,website_url,map_url,logo_url,trust_score)
 VALUES(v,trim(p_name),s,lower(trim(p_email)),trim(p_phone),trim(p_location),nullif(trim(p_region),''),nullif(trim(p_district),''),nullif(trim(p_landmark),''),nullif(p_website_url,''),nullif(p_map_url,''),nullif(p_logo_url,''),70);
 INSERT INTO public.vendor_memberships(vendor_id,user_id) VALUES(v,u);
 RETURN v;
END $$;

REVOKE ALL ON FUNCTION public.vendor_validate_profile(text,text,text,text,text,text,text),public.vendor_create_profile(text,text,text,text,text,text,text,text,text,text),public.vendor_update_profile(uuid,text,text,text,text,text,text,text,text,text,text),public.vendor_validate_price(),public.vendor_save_offer(uuid,uuid,uuid,numeric,text,boolean,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vendor_validate_profile(text,text,text,text,text,text,text),public.vendor_create_profile(text,text,text,text,text,text,text,text,text,text),public.vendor_update_profile(uuid,text,text,text,text,text,text,text,text,text,text),public.vendor_save_offer(uuid,uuid,uuid,numeric,text,boolean,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
