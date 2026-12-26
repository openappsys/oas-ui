/** 手工 Methods 页面清单（gen 跳过生成方法与 check-manual-pages 对账共用） */
export const MANUAL_METHODS_PAGE_FILES = ['avatar.md', 'collapse.md', 'form.md', 'image.md', 'toolbar.md']

export const MANUAL_METHODS_PAGES = MANUAL_METHODS_PAGE_FILES.flatMap((file) => [
  `components/${file}`,
  `en/components/${file}`,
])

/**
 * 纯函数命令式页面清单（非自定义元素，scan.mjs 不产 oas-* manifest，api:gen 无从生成）：
 * 由 check-manual-pages.mjs 对照源码函数签名与包根 value 导出做双向对账。
 */
export const FUNCTION_API_PAGES = [
  {
    files: ['components/confirm.md', 'en/components/confirm.md'],
    sourceFile: 'packages/ui/src/feedback/confirm/confirm.ts',
    entryFile: 'packages/ui/src/index.ts',
    moduleSuffix: './feedback/confirm',
  },
]
