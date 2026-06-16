
-- Convention: each object path starts with company_id/...
CREATE POLICY "tenant storage read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('media','logos','knowledge','imports')
    AND (storage.foldername(name))[1] = public.get_company_id(auth.uid())::text);

CREATE POLICY "tenant storage insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('media','logos','knowledge','imports')
    AND (storage.foldername(name))[1] = public.get_company_id(auth.uid())::text);

CREATE POLICY "tenant storage update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('media','logos','knowledge','imports')
    AND (storage.foldername(name))[1] = public.get_company_id(auth.uid())::text);

CREATE POLICY "tenant storage delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('media','logos','knowledge','imports')
    AND (storage.foldername(name))[1] = public.get_company_id(auth.uid())::text);
