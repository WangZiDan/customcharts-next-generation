// 把本机的三个测试数据源登记到本工具里（只登记环境变量名，不保存连接串和密码）。
// 环境变量不存在的会跳过；已经登记过的不会重复添加。
//   node scripts/seed-datasources.ts
import { newId } from '../server/src/crypto.ts';
import { readEnvVar } from '../server/src/db/connstring.ts';
import { getStore } from '../server/src/store.ts';
import type { DbKind } from '../shared/types.ts';

const SOURCES: { name: string; kind: DbKind; envVar: string }[] = [
  { name: '示例销售库（SQL Server，假数据）', kind: 'mssql', envVar: 'CUSTOMCHARTS_TEST_MSSQL' },
  { name: '示例销售库（MySQL，假数据）', kind: 'mysql', envVar: 'CUSTOMCHARTS_TEST_MYSQL' },
  { name: '业务库（PostgreSQL，只读）', kind: 'postgres', envVar: 'JADEDGE_ConnectionStrings__DatasetReader' },
];

const store = getStore();
const existing = store.listDataSources();
for (const s of SOURCES) {
  if (existing.some((d) => d.mode === 'env' && d.envVar === s.envVar)) {
    console.log(`已存在：${s.name}`);
    continue;
  }
  if (!readEnvVar(s.envVar)) {
    console.log(`跳过（没有环境变量 ${s.envVar}）：${s.name}`);
    continue;
  }
  const now = new Date().toISOString();
  store.saveDataSource({ id: newId('ds'), name: s.name, kind: s.kind, mode: 'env', envVar: s.envVar, secretEnc: null, createdAt: now, updatedAt: now });
  console.log(`已登记：${s.name}`);
}
store.close();
