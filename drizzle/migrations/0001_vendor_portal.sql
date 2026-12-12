-- Vendor access is independent of application roles; existing catalog rows are preserved.
ALTER TABLE public.vendors ADD COLUMN IF NOT EXISTS website_url text;
CREATE TABLE public.vendor_memberships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
 user_id uuid NOT NULL, role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','staff')),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(vendor_id,user_id)
);
CREATE UNIQUE INDEX vendor_one_active_owner ON public.vendor_memberships(vendor_id) WHERE role='owner' AND status='active';
CREATE INDEX vendor_memberships_user ON public.vendor_memberships(user_id,created_at DESC);
CREATE TABLE public.vendor_claim_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
 requester_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 proof_note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
 reviewer_id uuid, review_note text
);
CREATE UNIQUE INDEX vendor_claim_one_pending ON public.vendor_claim_requests(vendor_id,requester_id) WHERE status='pending';
CREATE INDEX vendor_claim_requester ON public.vendor_claim_requests(requester_id,created_at DESC);
CREATE INDEX vendor_claim_status ON public.vendor_claim_requests(status,created_at DESC);
CREATE INDEX vendor_claim_reviewer ON public.vendor_claim_requests(reviewer_id);
CREATE TABLE public.vendor_product_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
 requester_id uuid NOT NULL, product_name text NOT NULL, details text NOT NULL DEFAULT '', reference_url text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz, reviewer_id uuid, review_note text
);
CREATE INDEX vendor_product_requester ON public.vendor_product_requests(requester_id,created_at DESC);
CREATE INDEX vendor_product_vendor ON public.vendor_product_requests(vendor_id);
CREATE INDEX vendor_product_status ON public.vendor_product_requests(status,created_at DESC);
CREATE INDEX vendor_product_reviewer ON public.vendor_product_requests(reviewer_id);
GRANT SELECT ON public.vendor_memberships,public.vendor_claim_requests,public.vendor_product_requests TO authenticated;
GRANT ALL ON public.vendor_memberships,public.vendor_claim_requests,public.vendor_product_requests TO service_role;
ALTER TABLE public.vendor_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_claim_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_product_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY memberships_read_own ON public.vendor_memberships FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
CREATE POLICY claims_read ON public.vendor_claim_requests FOR SELECT TO authenticated USING(requester_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY product_requests_read ON public.vendor_product_requests FOR SELECT TO authenticated USING(requester_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')));

CREATE FUNCTION public.vendor_require_identity(p_confirmed boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_confirmed AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL) THEN
 RAISE EXCEPTION 'Confirm your account email before continuing' USING ERRCODE='42501'; END IF;
 RETURN u;
END $$;
CREATE FUNCTION public.vendor_validate_profile(p_name text,p_email text,p_phone text,p_location text,p_website_url text,p_map_url text,p_logo_url text) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF length(trim(p_name)) NOT BETWEEN 2 AND 160 OR length(trim(p_location)) NOT BETWEEN 1 AND 160 OR length(trim(p_phone)) NOT BETWEEN 3 AND 60 OR
 p_email IS NULL OR length(p_email)>254 OR trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
 RAISE EXCEPTION 'Enter a business name, valid email, phone and city' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY[p_website_url,p_map_url,p_logo_url]) url WHERE coalesce(url,'')<>'' AND (length(url)>2048 OR url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$')) THEN
 RAISE EXCEPTION 'URLs must use http or https' USING ERRCODE='22023'; END IF;
END $$;
CREATE FUNCTION public.vendor_create_profile(p_name text,p_email text,p_phone text,p_location text,p_region text,p_district text,p_landmark text,p_website_url text,p_map_url text,p_logo_url text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(true); v uuid; normalized text:=lower(regexp_replace(trim(p_name),'[^a-zA-Z0-9]','','g')); s text;
BEGIN
 PERFORM public.vendor_validate_profile(p_name,p_email,p_phone,p_location,p_website_url,p_map_url,p_logo_url);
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
CREATE FUNCTION public.vendor_update_profile(p_vendor_id uuid,p_name text,p_email text,p_phone text,p_location text,p_region text,p_district text,p_landmark text,p_website_url text,p_map_url text,p_logo_url text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(true);
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=p_vendor_id AND user_id=u AND status='active' AND role='owner') THEN RAISE EXCEPTION 'Not your business' USING ERRCODE='42501'; END IF;
 PERFORM public.vendor_validate_profile(p_name,p_email,p_phone,p_location,p_website_url,p_map_url,p_logo_url);
 UPDATE public.vendors SET name=trim(p_name),email=lower(trim(p_email)),phone=trim(p_phone),location=trim(p_location),region=nullif(trim(p_region),''),district=nullif(trim(p_district),''),landmark=nullif(trim(p_landmark),''),website_url=nullif(p_website_url,''),map_url=nullif(p_map_url,''),logo_url=nullif(p_logo_url,'') WHERE id=p_vendor_id;
END $$;
CREATE FUNCTION public.vendor_submit_claim(p_vendor_id uuid,p_proof_note text DEFAULT '') RETURNS public.vendor_claim_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(); business public.vendors; r public.vendor_claim_requests; auto_claim boolean;
BEGIN
 IF length(p_proof_note)>4000 THEN RAISE EXCEPTION 'Proof note is too long' USING ERRCODE='22023'; END IF;
 SELECT * INTO business FROM public.vendors WHERE id=p_vendor_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Business not found' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=p_vendor_id AND role='owner' AND status='active') THEN
 RAISE EXCEPTION 'This business already has an active owner' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.vendor_claim_requests WHERE vendor_id=p_vendor_id AND requester_id=u AND status='pending';
 IF FOUND THEN RETURN r; END IF;
 SELECT email_confirmed_at IS NOT NULL AND nullif(lower(trim(email)),'')=nullif(lower(trim(business.email)),'') INTO auto_claim FROM auth.users WHERE id=u;
 INSERT INTO public.vendor_claim_requests(vendor_id,requester_id,proof_note,status,reviewed_at,review_note)
 VALUES(p_vendor_id,u,coalesce(p_proof_note,''),CASE WHEN auto_claim THEN 'approved' ELSE 'pending' END,CASE WHEN auto_claim THEN now() END,CASE WHEN auto_claim THEN 'Verified account email matches business email' END) RETURNING * INTO r;
 IF auto_claim THEN
 INSERT INTO public.vendor_memberships(vendor_id,user_id,role,status) VALUES(p_vendor_id,u,'owner','active')
 ON CONFLICT(vendor_id,user_id) DO UPDATE SET role='owner',status='active';
 UPDATE public.vendor_claim_requests SET status='rejected',reviewed_at=now(),review_note='Business ownership verified for another applicant' WHERE vendor_id=p_vendor_id AND status='pending';
 END IF;
 RETURN r;
END $$;
CREATE FUNCTION public.vendor_review_claim(p_request_id uuid,p_approve boolean,p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(); r public.vendor_claim_requests; v uuid;
BEGIN
 IF public.has_role(u,'admin') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL OR length(p_note)>4000 THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 SELECT vendor_id INTO v FROM public.vendor_claim_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.vendors WHERE id=v FOR UPDATE;
 SELECT * INTO r FROM public.vendor_claim_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Request is no longer pending' USING ERRCODE='22023'; END IF;
 IF p_approve THEN
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=r.requester_id AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Applicant must confirm account email first' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=v AND role='owner' AND status='active') THEN RAISE EXCEPTION 'Business already has an owner' USING ERRCODE='23505'; END IF;
 INSERT INTO public.vendor_memberships(vendor_id,user_id,role,status) VALUES(v,r.requester_id,'owner','active') ON CONFLICT(vendor_id,user_id) DO UPDATE SET role='owner',status='active';
 END IF;
 UPDATE public.vendor_claim_requests SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewer_id=u,review_note=coalesce(p_note,'') WHERE id=p_request_id;
 IF p_approve THEN UPDATE public.vendor_claim_requests SET status='rejected',reviewed_at=now(),reviewer_id=u,review_note='Another applicant was approved' WHERE vendor_id=v AND status='pending'; END IF;
END $$;
CREATE FUNCTION public.vendor_request_product(p_vendor_id uuid,p_product_name text,p_details text DEFAULT '',p_reference_url text DEFAULT '') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(true); r uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=p_vendor_id AND user_id=u AND status='active') THEN RAISE EXCEPTION 'Not your business' USING ERRCODE='42501'; END IF;
 IF p_product_name IS NULL OR length(trim(p_product_name)) NOT BETWEEN 2 AND 200 OR length(p_details)>4000 OR (coalesce(p_reference_url,'')<>'' AND (length(p_reference_url)>2048 OR p_reference_url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$')) THEN RAISE EXCEPTION 'Enter a product name and valid reference URL' USING ERRCODE='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_vendor_id::text||lower(trim(p_product_name)),0));
 SELECT id INTO r FROM public.vendor_product_requests WHERE vendor_id=p_vendor_id AND requester_id=u AND lower(product_name)=lower(trim(p_product_name)) AND status='pending';
 IF FOUND THEN RETURN r; END IF;
 INSERT INTO public.vendor_product_requests(vendor_id,requester_id,product_name,details,reference_url) VALUES(p_vendor_id,u,trim(p_product_name),coalesce(p_details,''),nullif(p_reference_url,'')) RETURNING id INTO r;
 RETURN r;
END $$;
CREATE FUNCTION public.vendor_review_product(p_request_id uuid,p_approve boolean,p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity();
BEGIN
 IF public.has_role(u,'admin') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL OR length(p_note)>4000 THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 UPDATE public.vendor_product_requests SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewer_id=u,review_note=coalesce(p_note,'') WHERE id=p_request_id AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Request is no longer pending' USING ERRCODE='22023'; END IF;
END $$;

-- Direct API writes remain RLS-scoped. No vendor UPDATE policy is added.
CREATE POLICY vendor_prices_insert ON public.prices FOR INSERT TO authenticated WITH CHECK(vendor_id IN (SELECT vendor_id FROM public.vendor_memberships WHERE user_id=(select auth.uid()) AND status='active'));
CREATE POLICY vendor_prices_update ON public.prices FOR UPDATE TO authenticated USING(vendor_id IN (SELECT vendor_id FROM public.vendor_memberships WHERE user_id=(select auth.uid()) AND status='active')) WITH CHECK(vendor_id IN (SELECT vendor_id FROM public.vendor_memberships WHERE user_id=(select auth.uid()) AND status='active'));
CREATE POLICY vendor_prices_delete ON public.prices FOR DELETE TO authenticated USING(vendor_id IN (SELECT vendor_id FROM public.vendor_memberships WHERE user_id=(select auth.uid()) AND status='active'));
CREATE FUNCTION public.vendor_validate_price() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 -- Preserve trusted administrative/import behavior; apply vendor validation to caller-owned writes.
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE user_id=auth.uid() AND vendor_id=NEW.vendor_id AND status='active') THEN RAISE EXCEPTION 'Not your listing' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (NEW.vendor_id IS DISTINCT FROM OLD.vendor_id OR NEW.product_id IS DISTINCT FROM OLD.product_id OR NEW.variant_id IS DISTINCT FROM OLD.variant_id OR NEW.id IS DISTINCT FROM OLD.id) THEN RAISE EXCEPTION 'Listing identity cannot be changed' USING ERRCODE='42501'; END IF;
 IF NEW.price_ghs IS NULL OR NEW.price_ghs<=0 OR NEW.price_ghs::text IN ('NaN','Infinity','-Infinity') OR NEW.product_url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$' OR length(NEW.product_url)>2048 THEN RAISE EXCEPTION 'Enter a positive price and http/https listing URL' USING ERRCODE='22023'; END IF;
 IF NEW.variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.variants WHERE id=NEW.variant_id AND product_id=NEW.product_id) THEN RAISE EXCEPTION 'Variant must belong to selected product' USING ERRCODE='22023'; END IF;
 IF NEW.variant_id IS NULL AND EXISTS(SELECT 1 FROM public.variants WHERE product_id=NEW.product_id) THEN RAISE EXCEPTION 'Select a product variant' USING ERRCODE='22023'; END IF;
 IF TG_OP='INSERT' AND NEW.variant_id IS NULL THEN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.vendor_id::text||NEW.product_id::text,0));
 IF EXISTS(SELECT 1 FROM public.prices WHERE vendor_id=NEW.vendor_id AND product_id=NEW.product_id AND variant_id IS NULL) THEN RAISE EXCEPTION 'This listing already exists; edit it instead' USING ERRCODE='23505'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vendor_price_validation BEFORE INSERT OR UPDATE ON public.prices FOR EACH ROW EXECUTE FUNCTION public.vendor_validate_price();
CREATE FUNCTION public.vendor_save_offer(p_vendor_id uuid,p_product_id uuid,p_variant_id uuid,p_price numeric,p_url text,p_in_stock boolean,p_id uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); r uuid;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=p_vendor_id AND user_id=u AND status='active') THEN RAISE EXCEPTION 'Not your listing' USING ERRCODE='42501'; END IF;
 IF p_price IS NULL OR p_price<=0 OR p_price::text IN ('NaN','Infinity','-Infinity') OR p_url IS NULL OR p_url !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$' OR p_in_stock IS NULL THEN RAISE EXCEPTION 'Invalid listing' USING ERRCODE='22023'; END IF;
 IF p_id IS NOT NULL THEN
 UPDATE public.prices SET price_ghs=p_price,product_url=p_url,in_stock=p_in_stock WHERE id=p_id AND vendor_id=p_vendor_id AND product_id=p_product_id AND variant_id IS NOT DISTINCT FROM p_variant_id RETURNING id INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing not found' USING ERRCODE='42501'; END IF;
 ELSIF p_variant_id IS NOT NULL THEN
 INSERT INTO public.prices(vendor_id,product_id,variant_id,price_ghs,product_url,in_stock) VALUES(p_vendor_id,p_product_id,p_variant_id,p_price,p_url,p_in_stock)
 ON CONFLICT(variant_id,vendor_id) WHERE variant_id IS NOT NULL DO UPDATE SET price_ghs=EXCLUDED.price_ghs,product_url=EXCLUDED.product_url,in_stock=EXCLUDED.in_stock RETURNING id INTO r;
 ELSE
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_vendor_id::text||p_product_id::text,0));
 SELECT id INTO r FROM public.prices WHERE vendor_id=p_vendor_id AND product_id=p_product_id AND variant_id IS NULL ORDER BY id LIMIT 1;
 IF FOUND THEN UPDATE public.prices SET price_ghs=p_price,product_url=p_url,in_stock=p_in_stock WHERE id=r;
 ELSE INSERT INTO public.prices(vendor_id,product_id,price_ghs,product_url,in_stock) VALUES(p_vendor_id,p_product_id,p_price,p_url,p_in_stock) RETURNING id INTO r; END IF;
 END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.vendor_require_identity(boolean),public.vendor_validate_profile(text,text,text,text,text,text,text),public.vendor_create_profile(text,text,text,text,text,text,text,text,text,text),public.vendor_update_profile(uuid,text,text,text,text,text,text,text,text,text,text),public.vendor_submit_claim(uuid,text),public.vendor_review_claim(uuid,boolean,text),public.vendor_request_product(uuid,text,text,text),public.vendor_review_product(uuid,boolean,text),public.vendor_validate_price(),public.vendor_save_offer(uuid,uuid,uuid,numeric,text,boolean,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vendor_require_identity(boolean),public.vendor_validate_profile(text,text,text,text,text,text,text),public.vendor_create_profile(text,text,text,text,text,text,text,text,text,text),public.vendor_update_profile(uuid,text,text,text,text,text,text,text,text,text,text),public.vendor_submit_claim(uuid,text),public.vendor_review_claim(uuid,boolean,text),public.vendor_request_product(uuid,text,text,text),public.vendor_review_product(uuid,boolean,text),public.vendor_save_offer(uuid,uuid,uuid,numeric,text,boolean,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
