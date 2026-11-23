-- Imutabilidade do fechamento do mês (RN-24, SPEC-47). Um UPDATE só passa se
-- mudar `reopened_at` de nulo para uma data; qualquer outra alteração, ou
-- qualquer alteração num fechamento já reaberto, é recusada pelo banco.
-- Não há DELETE de propósito: a limpeza dos testes do e2e não passa por aqui.

CREATE OR REPLACE FUNCTION month_closes_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.reopened_at IS NOT NULL THEN
    RAISE EXCEPTION 'fechamento reaberto é imutável' USING ERRCODE = 'check_violation';
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.competence, NEW.methodology_version,
         NEW.signal_state, NEW.signal_last_change, NEW.signal_change_pp,
         NEW.plan_type, NEW.outside_calendar, NEW.contribution_cents,
         NEW.value_before_cents, NEW.positions, NEW.computed_orders,
         NEW.executable_orders, NEW.min_order_cents, NEW.round_lot_cents,
         NEW.concluded_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.competence, OLD.methodology_version,
         OLD.signal_state, OLD.signal_last_change, OLD.signal_change_pp,
         OLD.plan_type, OLD.outside_calendar, OLD.contribution_cents,
         OLD.value_before_cents, OLD.positions, OLD.computed_orders,
         OLD.executable_orders, OLD.min_order_cents, OLD.round_lot_cents,
         OLD.concluded_at)
  THEN
    RAISE EXCEPTION 'fechamento é imutável; só reabrir é permitido' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "month_closes_immutable"
  BEFORE UPDATE ON "month_closes"
  FOR EACH ROW EXECUTE FUNCTION month_closes_guard();
