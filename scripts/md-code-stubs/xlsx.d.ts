// SheetJS（npm 包名 `xlsx`）最小类型声明——仅供文档代码块编译门禁使用。
//
// 为什么手写而不是装包：SheetJS 由使用方在宿主侧自行安装（npm registry 版本停在 0.18.5，
// 官方推荐走 CDN 分发），本仓库不引入该依赖；门禁只需要覆盖文档配方实际用到的入口。
// 越界使用（例如 wb.Workbook）会编译失败，届时按需补声明，不要为了「能过」改成 any。
declare module 'xlsx' {
  /** 工作表：以 A1 样式地址为键 */
  export interface WorkSheet {
    [cell: string]: unknown
  }

  /** 工作簿：文档配方只用到表名列表与按表名取表 */
  export interface WorkBook {
    SheetNames: string[]
    Sheets: Record<string, WorkSheet | undefined>
  }

  export interface ParsingOptions {
    /** 日期单元格解析为 Date 对象（缺省为 1900 系统序列号） */
    cellDates?: boolean
    /** 解析行数上限：工作表解析阶段即封顶 */
    sheetRows?: number
    [option: string]: unknown
  }

  export interface SheetToJsonOptions {
    /** 1 → 数组形态（每行一个数组）；缺省为对象形态（首行做键） */
    header?: 1 | 2
    /** 缺失格的填充值 */
    defval?: unknown
    /** 是否产出空行 */
    blankrows?: boolean
    [option: string]: unknown
  }

  export interface Utils {
    sheet_to_json<T = Record<string, unknown>>(worksheet: WorkSheet, options?: SheetToJsonOptions): T[]
  }

  export const utils: Utils

  export function read(data: ArrayBuffer | Uint8Array | string, options?: ParsingOptions): WorkBook
}
