/** Several places to rewrite at once, which is more combinations than are worth trying. */
interface Order {
  customer: string;
  total: number;
  paid: boolean;
}

export function orderReport(orders: Order[], vips: string[]): string {
  const paid = orders.filter((order) => order.paid).map((order) => order.customer);
  const open = orders.map((order) => order.total).filter((total) => total > 0);
  const unpaid = orders.filter((order) => !order.paid).length;
  const large = orders.filter((order) => order.total > 1_000_000).length;
  const first = orders.filter((order) => order.total < 0)[0];
  const known = paid.filter((customer) => vips.includes(customer)).length;
  return [paid.length, open.length, unpaid, large, first?.customer, known].join('/');
}
