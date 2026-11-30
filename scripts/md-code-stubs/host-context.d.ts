// 文档代码块的「宿主上下文」声明——仅供 scripts/check-md-code.mjs 使用。
//
// 定位：docs 的 ts 片段是**片段**，不是完整程序。它们默认读者已经在自己的页面里拿到了
// demo 元素引用、宿主数据、业务 helper。这些名字在片段里没有定义，也不该由本库提供类型：
// 它们属于宿主的应用代码。本文件把它们声明为 any，让片段能独立编译。
//
// 纪律：
//   1. **只放宿主自备的东西**——demo/页面元素引用、宿主数据与业务函数、框架 helper。
//      本库自己的 API（组件的类、纯函数、子路径导出）**一律靠 import 解析真类型**，
//      不要往这里塞。塞进来等于关掉对那条 API 的检查，写错签名也发现不了。
//   2. 名字必须能一眼看出是宿主侧：`table`/`el` 是页面元素，`api`/`fetchRows` 是宿主取数，
//      `defineNuxtConfig`/`onMounted` 是框架 helper。
//   3. 新增名字要能说清「它在片段里代表什么」；说不清就说明该片段本身需要写完整（或 opt-out）。
declare let el: any
declare let table: any
declare let ganttEl: any
declare let form: any
declare let menu: any
declare let schema: any
declare let pack: any
declare let bar: any
declare let sku: any
declare let skuOpen: any
declare let summary: any
declare let price: any
declare let action: any
declare let countdown: any
declare let stateTag: any
declare let submitButton: any
declare let tag: any
declare let text: any
declare let TOTAL_STOCK: any

// 宿主数据与业务函数（示例数据、取数、渲染回调）
declare let api: any
declare let tasks: any
declare let resources: any
declare let resourceTasks: any
declare let sales: any
declare let orders: any
declare let rows: any
declare let total: any
declare let batch: any
declare let task: any
declare let events: any
declare let lastSeen: any
declare let controller: any
declare let sortModel: any
declare let filterValues: any
declare let panel: any
declare let fetchRows: any
declare let fetchAllRows: any
declare let fileInput: any
declare let render: any
declare let prevAnchor: any
declare let loadDescendantsInto: any
declare let collapseTo: any
declare let sliceFullLength: any
declare let nextExpandedSet: any
declare let restoreA: any
declare let restoreB: any
declare let undoA: any
declare let redoA: any
declare let undoB: any
declare let redoB: any
declare let appendAssistantBubble: any
declare let streamChat: any
declare let claimBtns: any
declare let claimApiCall: any
declare let queueSubmit: any
declare let renderProgress: any

// 框架 helper（片段所在宿主工程的全局注入）
declare let defineConfig: any
declare let defineNuxtConfig: any
declare let defineEventHandler: any
declare let renderOasToString: any
declare let onMounted: any
declare let useAsyncData: any

// Nuxt 构建期环境标志（import.meta.server/client 由 Nuxt 的 vite define 注入）
interface ImportMeta {
  server: boolean
  client: boolean
}
