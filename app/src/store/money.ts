// Who sees prices, rates, costs and order values. Workers and the production side see quantities only;
// admin, manager, sales and finance (anyone with "See money totals", "Add sales" or "Set prices") see money.
import { useAuth } from './auth';

export function useSeePrices() {
  const { can, isAdmin } = useAuth();
  return isAdmin || can('seeMoney') || can('sales') || can('setPrices');
}
