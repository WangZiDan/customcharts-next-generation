/** 明确识别业务写入；POST 查询、配置保存和 QTX 导出不属于业务写入。 */
export function isBusinessMutation(method: string, path: string): boolean {
  if (method === "POST")
    return [
      /^\/api\/textile\/flows$/,
      /^\/api\/textile\/flows\/[^/]+\/publish$/,
      /^\/api\/textile\/orders$/,
      /^\/api\/textile\/order-demo$/,
      /^\/api\/textile\/sources\/[^/]+\/import-order$/,
      /^\/api\/reports\/[^/]+\/records\/[^/]+$/,
    ].some((pattern) => pattern.test(path));
  return (
    method === "PUT" &&
    [
      /^\/api\/textile\/flows\/[^/]+$/,
      /^\/api\/textile\/orders\/[^/]+$/,
      /^\/api\/textile\/flows\/[^/]+\/order-link$/,
    ].some((pattern) => pattern.test(path))
  );
}
