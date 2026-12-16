-- An applicant must not approve their own request, even if they are also an administrator.
CREATE OR REPLACE FUNCTION public.vendor_review_claim(p_request_id uuid,p_approve boolean,p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(); r public.vendor_claim_requests; v uuid;
BEGIN
 IF public.has_role(u,'admin') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL OR length(p_note)>4000 THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 SELECT vendor_id INTO v FROM public.vendor_claim_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.vendors WHERE id=v FOR UPDATE;
 SELECT * INTO r FROM public.vendor_claim_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Request is no longer pending' USING ERRCODE='22023'; END IF;
 IF p_approve AND r.requester_id=u THEN RAISE EXCEPTION 'Another admin must approve your request' USING ERRCODE='42501'; END IF;
 IF p_approve THEN
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=r.requester_id AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Applicant must confirm account email first' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.vendor_memberships WHERE vendor_id=v AND role='owner' AND status='active') THEN RAISE EXCEPTION 'Business already has an owner' USING ERRCODE='23505'; END IF;
 INSERT INTO public.vendor_memberships(vendor_id,user_id,role,status) VALUES(v,r.requester_id,'owner','active') ON CONFLICT(vendor_id,user_id) DO UPDATE SET role='owner',status='active';
 END IF;
 UPDATE public.vendor_claim_requests SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewer_id=u,review_note=coalesce(p_note,'') WHERE id=p_request_id;
 IF p_approve THEN UPDATE public.vendor_claim_requests SET status='rejected',reviewed_at=now(),reviewer_id=u,review_note='Another applicant was approved' WHERE vendor_id=v AND status='pending'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.vendor_review_product(p_request_id uuid,p_approve boolean,p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=public.vendor_require_identity(); r public.vendor_product_requests;
BEGIN
 IF public.has_role(u,'admin') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL OR length(p_note)>4000 THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM public.vendor_product_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Request is no longer pending' USING ERRCODE='22023'; END IF;
 IF p_approve AND r.requester_id=u THEN RAISE EXCEPTION 'Another admin must approve your request' USING ERRCODE='42501'; END IF;
 UPDATE public.vendor_product_requests SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewer_id=u,review_note=coalesce(p_note,'') WHERE id=p_request_id;
END $$;
REVOKE ALL ON FUNCTION public.vendor_review_claim(uuid,boolean,text),public.vendor_review_product(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vendor_review_claim(uuid,boolean,text),public.vendor_review_product(uuid,boolean,text) TO authenticated;
NOTIFY pgrst,'reload schema';
