CREATE TABLE public.pin_settings (
  id boolean PRIMARY KEY DEFAULT true,
  pin_hash text NOT NULL,
  salt text NOT NULL,
  session_version integer NOT NULL DEFAULT 1,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pin_settings_single_row CHECK (id)
);

GRANT ALL ON public.pin_settings TO service_role;
ALTER TABLE public.pin_settings ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only the server (service role) reaches this table.

-- Counts one PIN attempt before the PIN is checked, so parallel guesses cannot skip the limit.
-- The 5th attempt in a row starts a 5-minute lock; a correct PIN clears the count.
CREATE OR REPLACE FUNCTION public.pin_claim_attempt()
RETURNS TABLE (allowed boolean, locked_until timestamptz)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  r public.pin_settings%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.pin_settings WHERE id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::timestamptz;
    RETURN;
  END IF;
  IF r.locked_until IS NOT NULL AND r.locked_until > now() THEN
    RETURN QUERY SELECT false, r.locked_until;
    RETURN;
  END IF;
  IF r.locked_until IS NOT NULL THEN
    r.failed_attempts := 0;
    r.locked_until := NULL;
  END IF;
  r.failed_attempts := r.failed_attempts + 1;
  IF r.failed_attempts >= 5 THEN
    r.locked_until := now() + interval '5 minutes';
  END IF;
  UPDATE public.pin_settings p
     SET failed_attempts = r.failed_attempts, locked_until = r.locked_until
   WHERE p.id;
  RETURN QUERY SELECT true, r.locked_until;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pin_claim_attempt() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pin_claim_attempt() TO service_role;