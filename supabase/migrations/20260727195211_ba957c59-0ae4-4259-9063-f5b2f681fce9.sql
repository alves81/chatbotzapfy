ALTER TABLE public.users ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS users_created_by_idx ON public.users(created_by);

DROP POLICY IF EXISTS users_update_admin ON public.users;
CREATE POLICY users_update_admin ON public.users
FOR UPDATE TO authenticated
USING (
  app_private.has_role(auth.uid(), 'super_admin')
  OR (
    app_private.has_role(auth.uid(), 'admin')
    AND company_id = app_private.get_company_id(auth.uid())
    AND created_by = auth.uid()
    AND role IN ('operator','supervisor')
  )
)
WITH CHECK (
  app_private.has_role(auth.uid(), 'super_admin')
  OR (
    app_private.has_role(auth.uid(), 'admin')
    AND company_id = app_private.get_company_id(auth.uid())
    AND created_by = auth.uid()
    AND role IN ('operator','supervisor')
  )
);

DROP POLICY IF EXISTS users_delete_admin ON public.users;
CREATE POLICY users_delete_admin ON public.users
FOR DELETE TO authenticated
USING (
  app_private.has_role(auth.uid(), 'super_admin')
  OR (
    app_private.has_role(auth.uid(), 'admin')
    AND company_id = app_private.get_company_id(auth.uid())
    AND created_by = auth.uid()
    AND role IN ('operator','supervisor')
  )
);

DROP POLICY IF EXISTS users_insert_admin ON public.users;
CREATE POLICY users_insert_admin ON public.users
FOR INSERT TO authenticated
WITH CHECK (
  app_private.has_role(auth.uid(), 'super_admin')
  OR (
    app_private.has_role(auth.uid(), 'admin')
    AND company_id = app_private.get_company_id(auth.uid())
    AND created_by = auth.uid()
    AND role IN ('operator','supervisor')
  )
);