-- P12: o gateway de IA espera "provedor/modelo" (ex.: google/gemini-2.5-flash); o default antigo era gpt-4o-mini.
ALTER TABLE public.ai_config ALTER COLUMN default_model SET DEFAULT 'google/gemini-2.5-flash';
UPDATE public.ai_config SET default_model = 'google/gemini-2.5-flash'
  WHERE default_model IS NULL OR position('/' in default_model) = 0;
