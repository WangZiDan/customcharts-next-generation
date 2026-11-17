/** Run initialization and the query on the same checked-out connection, failing closed. */
export interface MysqlReadConnection {
  query(options: {sql: string; values?: any[]; rowsAsArray?: boolean; timeout: number}): Promise<[unknown, unknown]>;
}
export async function mysqlReadonlyQuery(connection: MysqlReadConnection, sql: string, params: unknown[], requestedTimeout: number): Promise<[unknown, unknown]> {
  const timeout = Number.isFinite(requestedTimeout) ? Math.max(1, Math.min(Math.floor(requestedTimeout), 300_000)) : 60_000;
  await connection.query({sql:'SET SESSION TRANSACTION READ ONLY', timeout});
  await connection.query({sql:`SET SESSION max_execution_time = ${timeout}`, timeout});
  return connection.query({sql, values: params, rowsAsArray:true, timeout});
}
