// 账号的应急维护（直接操作本工具自己的配置库，不需要服务在运行）。
//   npm run users -- list      列出账号
//   npm run users -- reset     删除所有账号和登录会话；下次打开页面会重新出现「创建第一个账号」
// 报表和数据源不受影响。
import { getStore } from '../server/src/store.ts';

const cmd = process.argv[2];
const store = getStore();

if (cmd === 'list') {
  const users = store.listUsers();
  if (!users.length) console.log('还没有账号');
  for (const u of users) console.log(`${u.username}\t${u.displayName}\t${u.role === 'editor' ? '编辑者' : '查看者'}\t${u.disabled ? '已停用' : '正常'}`);
} else if (cmd === 'reset') {
  const n = store.countUsers();
  store.deleteAllUsers();
  console.log(`已删除 ${n} 个账号。重新打开页面即可创建第一个账号。`);
} else {
  console.log('用法：npm run users -- list | reset');
}
store.close();
