import { TextileStore } from "../server/src/textile/store.ts";
import { createOrderDemo } from "../server/src/textile/order-demo.ts";
const store = new TextileStore();
try {
  const existing = store.orders
    .all()
    .find((o) => o.demo && o.kind === "production" && o.lines.length > 1);
  const order = existing ?? createOrderDemo(store);
  console.log(`演示订单已就绪：/?section=orders&order=${order.id}`);
} finally {
  store.close();
}
