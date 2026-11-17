// 只创建独立的假数据演示流程，不读取业务库，不覆盖已有流程。
import { textileDemo } from "../shared/textile-demo.ts";
import { textileId } from "../shared/textile.ts";
import { TextileStore } from "../server/src/textile/store.ts";
const store = new TextileStore();
try {
  const existing = store.all().find((f) => f.demo);
  const flow = existing ?? store.save(textileDemo(textileId("flow")));
  console.log(`演示流程已就绪：/textile/${flow.id}`);
} finally {
  store.close();
}
