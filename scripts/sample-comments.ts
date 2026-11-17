// 示例销售库里表和字段的中文注释。新建测试库时由 gen-sample-sql.ts 一起写进去；
// 已经建好的测试库可以单独运行这个脚本补上（不重建库、不换密码）：
//   node scripts/sample-comments.ts
// 有几条故意写成「源：…；含义」的格式，和很多业务库的写法一样，用来演示按注释起名时会跳过来源那一段。
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

type Col = [mysqlDefinition: string, comment: string];

export const SAMPLE_COMMENTS: Record<string, { comment: string; columns: Record<string, Col> }> = {
  regions: {
    comment: '地区（销售区域的划分）',
    columns: {
      region_id: ['int NOT NULL', '地区编号'],
      region_name: ['varchar(20) NOT NULL', '地区名称'],
      zone: ['varchar(10) NOT NULL', '大区：东部、南部、北部、西部、中部'],
    },
  },
  categories: {
    comment: '商品品类',
    columns: {
      category_id: ['int NOT NULL', '品类编号'],
      category_name: ['varchar(20) NOT NULL', '品类名称'],
    },
  },
  customers: {
    comment: '客户；每个下过单的客户一行',
    columns: {
      customer_id: ['int NOT NULL', '客户编号'],
      customer_name: ['varchar(60) NOT NULL', '客户名称'],
      region_id: ['int NULL', '所在地区（关联地区表）'],
      segment: ['varchar(10) NOT NULL', '客户类型：企业、个人、经销商'],
      created_at: ['date NOT NULL', '建档日期'],
    },
  },
  products: {
    comment: '商品',
    columns: {
      product_id: ['int NOT NULL', '商品编号'],
      product_name: ['varchar(60) NOT NULL', '商品名称'],
      category_id: ['int NOT NULL', '所属品类（关联品类表）'],
      unit_price: ['decimal(10,2) NOT NULL', '标价（元）'],
      is_active: ['tinyint(1) NOT NULL', '是否在售'],
    },
  },
  orders: {
    comment: '源：erp.sales_order；订单（每张销售单一行）',
    columns: {
      order_id: ['int NOT NULL', '订单编号'],
      order_no: ['varchar(20) NOT NULL', '源：erp.sales_order.bill_no；订单号，给客户看的单号'],
      customer_id: ['int NOT NULL', '下单客户（关联客户表）'],
      order_date: ['datetime NOT NULL', '源：erp.sales_order.created；下单时间'],
      status: ['varchar(10) NOT NULL', '订单状态：待付款、已发货、已完成、已取消'],
      channel: ['varchar(10) NOT NULL', '销售渠道'],
    },
  },
  order_items: {
    comment: '订单明细：一张订单里的每个商品一行',
    columns: {
      item_id: ['int NOT NULL', '明细编号'],
      order_id: ['int NOT NULL', '所属订单（关联订单表）'],
      product_id: ['int NOT NULL', '商品（关联商品表）'],
      quantity: ['int NOT NULL', '数量'],
      unit_price: ['decimal(10,2) NOT NULL', '成交单价（元）'],
      discount: ['decimal(4,2) NOT NULL', '折扣率'],
      amount: ['decimal(12,2) NOT NULL', '成交金额（已扣折扣）'],
    },
  },
  sales_targets: {
    comment: '销售目标；按地区和月份',
    columns: {
      target_id: ['int NOT NULL', '目标编号'],
      region_id: ['int NOT NULL', '地区（关联地区表）'],
      target_month: ['date NOT NULL', '目标月份'],
      target_amount: ['decimal(14,2) NOT NULL', '目标金额（元）'],
    },
  },
};

const sq = (s: string) => s.replace(/'/g, "''");

/** SQL Server：有就更新，没有就加上 */
export function mssqlCommentSql(schema = 'dbo'): string {
  const one = (table: string, column: string | null, text: string) => {
    const level2 = column ? `, @level2type = N'COLUMN', @level2name = N'${column}'` : '';
    const exists = `SELECT 1 FROM sys.extended_properties ep WHERE ep.class = 1 AND ep.name = N'MS_Description'
      AND ep.major_id = OBJECT_ID(N'${schema}.${table}') AND ep.minor_id = ${column ? `COLUMNPROPERTY(OBJECT_ID(N'${schema}.${table}'), N'${column}', 'ColumnId')` : '0'}`;
    const args = `@name = N'MS_Description', @value = N'${sq(text)}', @level0type = N'SCHEMA', @level0name = N'${schema}', @level1type = N'TABLE', @level1name = N'${table}'${level2}`;
    return `IF EXISTS (${exists}) EXEC sys.sp_updateextendedproperty ${args}; ELSE EXEC sys.sp_addextendedproperty ${args};`;
  };
  const lines: string[] = [];
  for (const [table, t] of Object.entries(SAMPLE_COMMENTS)) {
    lines.push(one(table, null, t.comment));
    for (const [col, [, text]] of Object.entries(t.columns)) lines.push(one(table, col, text));
  }
  return lines.join('\n');
}

/** MySQL：改字段注释要带上完整的字段定义 */
export function mysqlCommentSql(): string {
  const lines: string[] = [];
  for (const [table, t] of Object.entries(SAMPLE_COMMENTS)) {
    lines.push(`ALTER TABLE \`${table}\` COMMENT = '${sq(t.comment)}';`);
    const mods = Object.entries(t.columns).map(([col, [def, text]]) => `MODIFY COLUMN \`${col}\` ${def} COMMENT '${sq(text)}'`);
    lines.push(`ALTER TABLE \`${table}\` ${mods.join(', ')};`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- 直接运行：给已有的测试库补上注释
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { readEnvVar } = await import('../server/src/db/connstring.ts');
  const DB = 'customcharts_test';

  // sqlcmd 和建库脚本一样经由 PowerShell 调用（直接从 Node 启动时它会误报参数冲突，而且不返回错误码）
  const file = join(tmpdir(), `customcharts-comments-${process.pid}.sql`);
  writeFileSync(file, `SET NOCOUNT ON;\n${mssqlCommentSql()}\nGO\n`, 'utf8');
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `& sqlcmd -E -S localhost -C -b -d ${DB} -f 65001 -i '${file}'; exit $LASTEXITCODE`], { encoding: 'utf8' });
  rmSync(file, { force: true });
  const said = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  console.log(r.status === 0 && !said ? 'SQL Server 示例库：注释已更新' : `SQL Server 示例库没有更新（${said.slice(0, 200) || r.error?.message || r.status}）`);

  const rootPw = readEnvVar('CUSTOMCHARTS_TEST_MYSQL_ROOT');
  if (!rootPw) console.log('MySQL 示例库没有更新（没有读到 root 密码的环境变量）');
  else {
    const mysql = await import('mysql2/promise');
    try {
      const conn = await mysql.createConnection({ host: '127.0.0.1', port: 3307, user: 'root', password: rootPw, database: DB, multipleStatements: true, charset: 'utf8mb4' });
      await conn.query(mysqlCommentSql());
      await conn.end();
      console.log('MySQL 示例库：注释已更新');
    } catch (e: any) {
      console.log(`MySQL 示例库没有更新（${String(e?.code ?? e?.message ?? e).slice(0, 120)}）`);
    }
  }
}
