# Project architecture
- Vendor access lives in vendor_memberships, never user_roles: business ownership must not grant application administration.
- Vendor API uses the caller's verified Auth token and typed PostgreSQL RPCs/RLS, not a service-role client: keep ownership checks in Cloud and isolate businesses.
- Business registration, claims and moderation run atomically in narrowly scoped RPCs with empty search_path: prevent self-approval and concurrent takeovers.
- Vendor price writes preserve listing identity and existing history triggers: membership grants access to existing offers, never copies or reassigns them.
- Keep the timestamped vendor SQL source in supabase/migrations; apply through the Lovable migration tool which records Drizzle history and generates types.
- Vendor UI helpers stay in src/components and src/lib, while src/routes holds only route modules: preserve file-based route generation.
- Vendor account transitions clear vendor queries, and moderation keys include the verified account ID: prevent cross-account cached private data.
- Existing listing edits preserve their identity and do not depend on a fresh variant lookup: legacy offers remain manageable without reassignment.
- Vendor review RPCs reject approval by the applicant even with an admin role: ownership review must remain independent.
