declare module "sql.js" {
  interface QueryExecResult {
    columns: string[];
    values: any[][];
  }

  interface Statement {
    bind(params?: Record<string, any>): boolean;
    step(): boolean;
    getAsObject<T = Record<string, any>>(): T;
    free(): boolean;
  }

  class Database {
    constructor(data?: ArrayLike<number> | Buffer | null);
    run(sql: string, params?: Record<string, any>): Database;
    exec(sql: string): QueryExecResult[];
    prepare(sql: string): Statement;
    export(): Uint8Array;
    close(): void;
  }

  interface SqlJsStatic {
    Database: typeof Database;
  }

  function initSqlJs(config?: object): Promise<SqlJsStatic>;

  export default initSqlJs;
  export type { Database as Database, SqlJsStatic as SqlJsStatic };
}
