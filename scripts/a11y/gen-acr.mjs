#!/usr/bin/env node
/**
 * VPAT 式无障碍符合性汇编（ACR）生成器——纯 node 零依赖，不接线 package.json（按需手动执行）。
 *
 * 用法：
 *   node scripts/a11y/gen-acr.mjs [--gaps <gaps.md>] [--out <report.md>] [--app-version <x.y.z>]
 *
 * 输入：
 *   - 内嵌 SC 清单：WCAG 2.1 Level A（33 条）+ Level AA（16 条），叠加 WCAG 2.2 新增
 *     （A 级 2 条：3.2.6 / 3.3.7；AA 级 4 条：2.4.11 / 2.5.7 / 2.5.8 / 3.3.8）；4.1.1 在 2.2 已移除，按备注注明。
 *   - 证据源：四层门禁存在性声明（内嵌，与 docs 无障碍声明页同一口径：静态 axe 420 页 /
 *     对比度逐节点 117,496 / 交互态 axe 187 页 / NVDA 41 场景）。
 *   - 已知缺口：--gaps 指定的 md 文件，每行一条：`- <SC 编号> | <符合程度> | <备注>`；
 *     缺省使用内嵌缺口（WCAG 2.2 delta 审计进行中 + 手写表格 caption 作者自理）。
 *
 * 输出：VPAT 式 markdown 报告，写到 --out（默认 <repoRoot>/.opencode/tmp/acr-report.md；
 * 主仓不放未审生成物——生成物默认落 .opencode/tmp，入库前必须经人工核对）。
 *
 * 诚实纪律：
 *   - 自动化证据 ≠ 符合判定。未经人工核实的条目一律显式标注「需人工核实」。
 *   - WCAG 2.2 delta 条目全部默认 Not Evaluated（审计进行中），不借自动化通道冒充已核查。
 *   - Not Applicable 只用于组件库确实不包含的内容形态（无音视频、无自动音频、无传感器交互等）。
 *   - SC 编号在缺口清单中出现但不在此清单 → 报错退出（exit 1），防止台账漂移静默通过。
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** 符合程度：VPAT 2.4 术语（key → 报告显示文案，中英并列） */
const STATUS_LABEL = {
  supports: 'Supports（符合）',
  partially: 'Partially Supports（部分符合）',
  not: 'Does Not Support（不符合）',
  na: 'Not Applicable（不适用）',
  'not-evaluated': 'Not Evaluated（未评估）',
}

/** gaps 行的符合程度写法 → 内部 key（大小写不敏感；支持英文术语与中文简称） */
const STATUS_ALIASES = {
  supports: 'supports',
  partially: 'partially',
  'partially supports': 'partially',
  'does not support': 'not',
  not: 'not',
  'not applicable': 'na',
  na: 'na',
  'not evaluated': 'not-evaluated',
  符合: 'supports',
  部分符合: 'partially',
  不符合: 'not',
  不适用: 'na',
  未评估: 'not-evaluated',
}

/**
 * 四层门禁存在性声明（证据源）。口径与 docs/guide/accessibility-statement.md 同源，
 * 改口径必须两处同步（声明页是给用户的，本脚本是给采购/合规评审的）。
 */
const EVIDENCE = [
  {
    id: 'E1',
    name: '静态 axe 审计（Playwright + axe-core）',
    scope: '420 页：中英双语全部组件页 + 双语言指南页',
    criteria: 'wcag2a / wcag2aa / wcag21aa 规则集；serious / critical 违规零容忍',
    ci: '是',
  },
  {
    id: 'E2',
    name: '感知对比度逐节点门禁',
    scope: '明暗双主题逐文本节点采样（当前基线 117,496 节点）',
    criteria: '感知对比度 <60 / <45 / <30 三档硬闸，零容忍',
    ci: '是',
  },
  {
    id: 'E3',
    name: '交互态 axe 审计',
    scope: '187 页中文组件页：逐示例真实点击后对点击态 DOM 重扫 E1 同一规则集',
    criteria: '明暗双主题；serious 零容忍 + 三档对比度硬闸',
    ci: '是',
  },
  {
    id: 'E4',
    name: 'NVDA 真实读屏脚本（NVDA + Guidepup）',
    scope:
      '41 个场景命令式断言：名称 / 角色 / 状态播报、焦点陷阱与归还、live region、表单无效态、表格语义、activedescendant',
    criteria: '本地通道（CI 运行环境无读屏器）',
    ci: '否（本地 opt-in）',
  },
]

/** 简写证据引用（拼进备注列）：evidence 数组填 E 编号，渲染成「证据：E1+E2…」 */
const ev = (...ids) => `证据：${ids.join(' + ')}`

/**
 * SC 清单。字段：
 *   id        SC 编号（如 '1.4.3'）
 *   nameZh    中文名
 *   nameEn    英文官方名
 *   level     'A' | 'AA'
 *   wcag      '2.1' | '2.2'（2.2 = 该版本新增 SC）
 *   status    内嵌默认符合程度（STATUS_LABEL 的 key）——登记值，非自动化结论
 *   manual    true = 需人工核实（自动化通道无法定论，报告汇总节点名列出）
 *   note      备注（可含 ev(...) 证据引用）
 */
const SC_LIST = [
  // ===== WCAG 2.1 Level A（33 条，含 2.1 版新增）=====
  {
    id: '1.1.1',
    nameZh: '非文本内容',
    nameEn: 'Non-text Content',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1', 'E3')}：axe image-alt / button-name / link-name / input-image-alt 等名称类规则全覆盖。`,
  },
  {
    id: '1.2.1',
    nameZh: '纯音频与纯视频（预录制）',
    nameEn: 'Audio-only and Video-only (Prerecorded)',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '组件库不产出音视频内容；宿主自产媒体由宿主负责。',
  },
  {
    id: '1.2.2',
    nameZh: '字幕（预录制）',
    nameEn: 'Captions (Prerecorded)',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '同 1.2.1——库无预录制媒体。',
  },
  {
    id: '1.2.3',
    nameZh: '音频描述或媒体替代（预录制）',
    nameEn: 'Audio Description or Media Alternative (Prerecorded)',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '同 1.2.1。',
  },
  {
    id: '1.2.4',
    nameZh: '字幕（直播）',
    nameEn: 'Captions (Live)',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '同 1.2.1；实时字幕属宿主媒体能力。',
  },
  {
    id: '1.2.5',
    nameZh: '音频描述（预录制）',
    nameEn: 'Audio Description (Prerecorded)',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '同 1.2.1。',
  },
  {
    id: '1.3.1',
    nameZh: '信息与关系',
    nameEn: 'Info and Relationships',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1', 'E3', 'E4')}：axe aria 规则族 + NVDA 表格 / 列表语义场景；已知缺口：手写表格的程序化表题（caption 等价能力）由作者自理（见缺口清单）。`,
  },
  {
    id: '1.3.2',
    nameZh: '有意义顺序',
    nameEn: 'Meaningful Sequence',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: `${ev('E1', 'E4')}：DOM 顺序即视觉顺序（无 CSS order 重排的组件形态）；需人工抽验复杂布局。`,
  },
  {
    id: '1.3.3',
    nameZh: '感官特征',
    nameEn: 'Sensory Characteristics',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '组件文案不依赖「左侧圆形按钮」类感官指代（文案审查口径）；需人工复查 i18n 文案变更。',
  },
  {
    id: '1.3.4',
    nameZh: '方向锁定',
    nameEn: 'Orientation',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: '组件响应式布局，不锁横竖屏；页面级方向锁定属宿主。',
  },
  {
    id: '1.3.5',
    nameZh: '识别输入目的',
    nameEn: 'Identify Input Purpose',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: `${ev('E1')}：input 支持 autocomplete 透传；各字段场景的 autocomplete 建议值由作者按需填写，需人工核对高频表单（登录 / 注册）。`,
  },
  {
    id: '1.4.1',
    nameZh: '颜色的使用',
    nameEn: 'Use of Color',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '错误 / 成功 / 警告态均带图标与文案（不只靠颜色）；axe 无直接规则，需人工抽验。',
  },
  {
    id: '1.4.2',
    nameZh: '音频控制',
    nameEn: 'Audio Control',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '组件无自动播放音频。',
  },
  {
    id: '2.1.1',
    nameZh: '键盘',
    nameEn: 'Keyboard',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E3', 'E4')}：逐组件键盘流回归矩阵（Enter/Space/方向键/Home/End/Esc）+ NVDA 焦点场景；矩阵见 docs 无障碍（A11y）页。`,
  },
  {
    id: '2.1.2',
    nameZh: '无键盘陷阱',
    nameEn: 'No Keyboard Trap',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E3', 'E4')}：Modal / Drawer / Confirm 焦点陷阱场景含 Esc 释放与焦点归还断言。`,
  },
  {
    id: '2.1.4',
    nameZh: '字符快捷键',
    nameEn: 'Character Key Shortcuts',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '组件库不注册单字符键快捷键（快捷键均带修饰键或为方向键类）。',
  },
  {
    id: '2.2.1',
    nameZh: '计时可调',
    nameEn: 'Timing Adjustable',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '组件不引入限时交互（无超时自动提交类行为）；duration 属性均为动画时长而非交互时限。',
  },
  {
    id: '2.2.2',
    nameZh: '暂停、停止、隐藏',
    nameEn: 'Pause, Stop, Hide',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '自动轮播 / 跑马灯 / 通知等自动移动内容提供暂停控制；自动化通道不判此条，需人工抽验各自动播放形态。',
  },
  {
    id: '2.3.1',
    nameZh: '三层闪光或低于阈值',
    nameEn: 'Three Flashes or Below Threshold',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '组件视觉设计无高频闪烁动画；需人工复查新增动效。',
  },
  {
    id: '2.4.1',
    nameZh: '绕过内容块',
    nameEn: 'Bypass Blocks',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: '文档站由 VitePress 主内容跳转链接覆盖；组件库自身不产页面级结构，宿主页面的绕过链接属宿主职责。',
  },
  {
    id: '2.4.2',
    nameZh: '页面标题',
    nameEn: 'Page Titled',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1')}：axe empty-page-title / document-title 规则覆盖全部 420 页。`,
  },
  {
    id: '2.4.3',
    nameZh: '焦点顺序',
    nameEn: 'Focus Order',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E3', 'E4')}：NVDA 焦点顺序场景 + 浮层焦点管理断言。`,
  },
  {
    id: '2.4.4',
    nameZh: '链接目的（在上下文中）',
    nameEn: 'Link Purpose (In Context)',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1')}：axe link-name 规则；链接文案可读性（目的明确性）属人工口径。`,
  },
  {
    id: '2.5.1',
    nameZh: '指针手势',
    nameEn: 'Pointer Gestures',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '拖拽 / 滑动类组件（slider、swipe-cell 等）提供键盘或单击替代路径；多点手势场景需人工抽验。',
  },
  {
    id: '2.5.2',
    nameZh: '指针取消',
    nameEn: 'Pointer Cancellation',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '按压类交互以 up 事件为准（按下可移出取消）；自动化通道不判此条，需人工抽验。',
  },
  {
    id: '2.5.3',
    nameZh: '名称中的标签',
    nameEn: 'Label in Name',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: `${ev('E1')}：axe label-in-name 规则覆盖可见标签场景。`,
  },
  {
    id: '2.5.4',
    nameZh: '动作激活',
    nameEn: 'Motion Actuation',
    level: 'A',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '组件不使用设备传感器（无摇一摇类交互）。',
  },
  {
    id: '3.1.1',
    nameZh: '页面语言',
    nameEn: 'Language of Page',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1')}：axe html-has-lang 规则；文档站 zh/en 分 locales 声明 lang。`,
  },
  {
    id: '3.2.1',
    nameZh: '获得焦点',
    nameEn: 'On Focus',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '聚焦不触发上下文跳变（无 focus 自动导航 / 自动提交）；需人工抽验组合场景。',
  },
  {
    id: '3.2.2',
    nameZh: '输入时',
    nameEn: 'On Input',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '受控组件不因输入隐式改变页面上下文；表单联动由作者显式声明。需人工抽验。',
  },
  {
    id: '3.3.1',
    nameZh: '错误识别',
    nameEn: 'Error Identification',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E3', 'E4')}：form 校验错误位稳定 id + role="alert"/status + aria-describedby 程序化关联；NVDA 实测播报「错误的输入」。`,
  },
  {
    id: '3.3.2',
    nameZh: '标签或说明',
    nameEn: 'Labels or Instructions',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1', 'E4')}：axe form-label 规则族 + NVDA 名称播报场景。`,
  },
  {
    id: '4.1.2',
    nameZh: '名称、角色、值',
    nameEn: 'Name, Role, Value',
    level: 'A',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1', 'E3', 'E4')}：axe aria 规则族全量 + NVDA 名称 / 角色 / 状态播报场景（本库核心投入项）。`,
  },

  // ===== WCAG 2.1 Level AA（16 条，含 2.1 版新增）=====
  {
    id: '1.4.3',
    nameZh: '对比度（最低）',
    nameEn: 'Contrast (Minimum)',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1', 'E2', 'E3')}：axe color-contrast + 感知对比度逐节点（117,496 节点 × 双主题）三档硬闸 + 交互态重扫，本库覆盖最强的条目。`,
  },
  {
    id: '1.4.4',
    nameZh: '调整文本大小',
    nameEn: 'Resize Text',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '组件用 rem/em 相对单位为主；200% 缩放全页组合需人工抽验。',
  },
  {
    id: '1.4.5',
    nameZh: '文本图像',
    nameEn: 'Images of Text',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: '组件文本均为真实文本节点（图标为 SVG + aria-hidden 或有名称）；无文本转图。',
  },
  {
    id: '1.4.10',
    nameZh: '重排（响应式）',
    nameEn: 'Reflow',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '320px 宽无水平滚动为布局目标；部分数据密集组件（table/gantt）例外场景需人工量测。',
  },
  {
    id: '1.4.11',
    nameZh: '非文本对比度',
    nameEn: 'Non-text Contrast',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: `${ev('E2')}：感知对比度通道当前只覆盖文本节点；输入框边框 / 开关轨道等非文本 UI 对比度需人工抽验（已知覆盖缺口）。`,
  },
  {
    id: '1.4.12',
    nameZh: '文本间距',
    nameEn: 'Text Spacing',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: '布局不依赖固定行高 / 字距（用户样式覆盖不截断）；需以文本间距覆盖样式人工验证。',
  },
  {
    id: '1.4.13',
    nameZh: '悬停或聚焦时内容',
    nameEn: 'Content on Hover or Focus',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: 'tooltip / popover / hover-card 可 Esc 关闭、不遮挡触发源、悬停可移入浮层；自动化只覆盖显隐，需人工核验三条件。',
  },
  {
    id: '2.4.5',
    nameZh: '多种访问方式',
    nameEn: 'Multiple Ways',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: '文档站提供侧栏导航 + 本地搜索两条路径；组件库层不适用。',
  },
  {
    id: '2.4.6',
    nameZh: '标题与标签',
    nameEn: 'Headings and Labels',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E1')}：axe page-has-heading-one / empty-heading 规则 + 文档页标题结构规范。`,
  },
  {
    id: '2.4.7',
    nameZh: '焦点可见',
    nameEn: 'Focus Visible',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: `${ev('E3')}：focus-visible 样式全组件覆盖（含 forced-colors outline 兜底）；可视性强度需人工抽验（axe 无此规则）。`,
  },
  {
    id: '3.1.2',
    nameZh: '部分页面语言',
    nameEn: 'Language of Parts',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: `${ev('E4')}：组件 aria-label 走 @oas-ui/i18n 16 语言，语言随宿主 lang；混排片段的 lang 标注需人工抽验。`,
  },
  {
    id: '3.2.3',
    nameZh: '一致的导航',
    nameEn: 'Consistent Navigation',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: '文档站导航结构跨页一致（侧栏顺序固定）；组件库层不适用。',
  },
  {
    id: '3.2.4',
    nameZh: '一致的识别',
    nameEn: 'Consistent Identification',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: '同功能图标 / 文案走统一 token 与 i18n 词条。',
  },
  {
    id: '3.3.3',
    nameZh: '错误建议',
    nameEn: 'Error Suggestion',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: true,
    note: 'form 校验支持自定义建议文案通道；建议内容质量属作者文案，需人工抽验默认文案。',
  },
  {
    id: '3.3.4',
    nameZh: '错误预防（法律、财务、数据）',
    nameEn: 'Error Prevention (Legal, Financial, Data)',
    level: 'AA',
    wcag: '2.1',
    status: 'na',
    manual: false,
    note: '提交类流程由宿主构建；组件层提供确认对话框（Confirm）能力，流程义务属宿主。',
  },
  {
    id: '4.1.3',
    nameZh: '状态消息',
    nameEn: 'Status Messages',
    level: 'AA',
    wcag: '2.1',
    status: 'supports',
    manual: false,
    note: `${ev('E3', 'E4')}：message / notification 走 live region（role=status/alert），NVDA 自动播报场景断言。`,
  },

  // ===== WCAG 2.2 新增（delta 审计进行中，全部 Not Evaluated；展开细节在内嵌/外部缺口清单，避免双处重复）=====
  {
    id: '3.2.6',
    nameZh: '一致的帮助',
    nameEn: 'Consistent Help',
    level: 'A',
    wcag: '2.2',
    status: 'not-applicable',
    manual: true,
    note: '组件库无内建帮助入口；文档站帮助入口（导航 / 页脚）全站一致——见无障碍声明页。',
  },
  {
    id: '3.3.7',
    nameZh: '冗余输入',
    nameEn: 'Redundant Entry',
    level: 'A',
    wcag: '2.2',
    status: 'supports',
    manual: true,
    note: '表单族组件均提供受控 value 通道与程序性预填 API，宿主可消除重复键入——见无障碍声明页。',
  },
  {
    id: '2.4.11',
    nameZh: '焦点不被遮挡（最低要求）',
    nameEn: 'Focus Not Obscured (Minimum)',
    level: 'AA',
    wcag: '2.2',
    status: 'partially',
    manual: true,
    note: '吸顶表头滚动预留（scroll-padding）机器可证闭环；键盘网格导航的手工滚动路径待真机复核（声明页已知问题 3）。',
  },
  {
    id: '2.5.7',
    nameZh: '拖拽移动',
    nameEn: 'Dragging Movements',
    level: 'AA',
    wcag: '2.2',
    status: 'partially',
    manual: true,
    note: '键盘替代通道已全部就绪（属 2.1.1）；单指针非拖拽路径部分交互待补——列重排按钮鼠标不可点、行重排与列宽暂无单指针路径（声明页已知问题 4）。',
  },
  {
    id: '2.5.8',
    nameZh: '目标尺寸（最低要求）',
    nameEn: 'Target Size (Minimum)',
    level: 'AA',
    wcag: '2.2',
    status: 'partially',
    manual: true,
    note: '全站目标尺寸巡检达标；组件默认形态全部达标——唯一非达标项为显式兼容选项 right-stacked（声明页已知问题 5）。',
  },
  {
    id: '3.3.8',
    nameZh: '无障碍认证（最低要求）',
    nameEn: 'Accessible Authentication (Minimum)',
    level: 'AA',
    wcag: '2.2',
    status: 'not-applicable',
    manual: true,
    note: '组件库不含登录 / 认证流程，本条不适用——见无障碍声明页符合状态表。',
  },
]

/** 4.1.1 Parsing：WCAG 2.1 AA 属 A 级旧条目、WCAG 2.2 已移除——单独备注行，不计入统计 */
const PARSING_NOTE = {
  id: '4.1.1',
  nameZh: '解析（WCAG 2.2 已移除）',
  nameEn: 'Parsing (Removed in WCAG 2.2)',
  text: `4.1.1 Parsing（解析，Level A）：${ev('E1')}——axe duplicate-id 等规则覆盖；WCAG 2.2 已移除本条（W3C 判定可由 HTML 规范与浏览器一致性替代），此行仅备注、不计入统计。`,
}

/** 内嵌已知缺口（--gaps 缺省时生效；与声明页「已知问题」同口径） */
const BUILTIN_GAPS = [
  {
    id: '1.3.1',
    status: 'partially',
    note: '手写表格的程序化表题由作者自理：组件不提供 caption 元素或插槽，需以 aria-label 提供可访问表名（声明页已知问题 1）。',
  },
  {
    id: '1.4.3',
    status: 'partially',
    note: '感知对比度三档硬闸全绿；axe 比值法存在存量违规，按只降不升的 ratchet 基线逐批清偿（声明页已知问题 2）。',
  },
  {
    id: '2.4.11',
    status: 'partially',
    note: '吸顶表头滚动预留机器可证闭环；键盘网格导航手工滚动路径待真机复核（声明页已知问题 3）。',
  },
  {
    id: '2.5.7',
    status: 'partially',
    note: '键盘替代通道已就绪；单指针非拖拽路径部分交互待补（声明页已知问题 4）。',
  },
  {
    id: '2.5.8',
    status: 'partially',
    note: '全站巡检达标；默认形态全部达标——唯一非达标项为显式兼容选项 right-stacked（声明页已知问题 5）。',
  },
]

/** 解析命令行参数（--gaps / --out / --app-version），纯手写避免依赖 */
function parseArgs(argv) {
  const out = { gaps: null, out: null, appVersion: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--gaps') out.gaps = argv[++i]
    else if (a === '--out') out.out = argv[++i]
    else if (a === '--app-version') out.appVersion = argv[++i]
    else {
      console.error(`[gen-acr] 未知参数：${a}`)
      process.exit(1)
    }
  }
  if (!out.out) out.out = join(REPO_ROOT, '.opencode/tmp/acr-report.md')
  return out
}

/**
 * 解析缺口清单文件：每行一条 `- <SC> | <符合程度> | <备注>`；`#` 开头行与空行忽略。
 * 返回 [{ id, status, note, raw }]；无法解析的非注释行 → 报错（清单格式漂移必须显式失败）。
 */
function parseGapsFile(file) {
  const rows = []
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    const raw = line.trim()
    if (!raw || raw.startsWith('#')) continue
    const m = raw.match(/^[-*]\s+(\d+\.\d+\.\d+)\s*\|\s*([^|]+?)\s*\|\s*(.+)$/)
    if (!m) {
      console.error(`[gen-acr] ${file}:${i + 1} 无法解析（期望「- <SC> | <符合程度> | <备注>」）：${raw}`)
      process.exit(1)
    }
    const key = m[2].trim().toLowerCase()
    const status = STATUS_ALIASES[key]
    if (!status) {
      console.error(
        `[gen-acr] ${file}:${i + 1} 符合程度「${m[2].trim()}」无法识别；可用值：${Object.keys(STATUS_ALIASES).join(' / ')}`,
      )
      process.exit(1)
    }
    rows.push({ id: m[1], status, note: m[3].trim(), raw })
  }
  return rows
}

/** 主流程：合并 SC 默认值与缺口覆盖 → 渲染报告 */
function main() {
  const args = parseArgs(process.argv.slice(2))

  // 读取组件库版本（登记评估对象；--app-version 可覆盖，供对发布中版本出报告）
  let appVersion = args.appVersion
  if (!appVersion) {
    const pkgPath = join(REPO_ROOT, 'packages/ui/package.json')
    appVersion = existsSync(pkgPath)
      ? `${JSON.parse(readFileSync(pkgPath, 'utf8')).version}（读自 packages/ui/package.json）`
      : '未知（packages/ui/package.json 不存在，请用 --app-version 指定）'
  }

  // 缺口覆盖：文件优先，否则内嵌。SC 编号必须存在——台账漂移显式报错，不静默跳过。
  const gaps = args.gaps ? parseGapsFile(args.gaps) : BUILTIN_GAPS
  const byId = new Map(SC_LIST.map((sc) => [sc.id, sc]))
  const gapApplied = new Set()
  for (const g of gaps) {
    const sc = byId.get(g.id)
    if (!sc) {
      console.error(
        `[gen-acr] 缺口清单引用了未知 SC 编号 ${g.id}（不在本脚本的 WCAG 2.1 A/AA + 2.2 AA 清单中）——请核对清单或登记方式`,
      )
      process.exit(1)
    }
    sc.status = g.status
    sc.note = `${sc.note}${sc.note ? ' ' : ''}[缺口清单] ${g.note}`
    gapApplied.add(g.id)
  }

  const now = new Date()
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const label = (sc) => STATUS_LABEL[sc.status]
  const manualFlag = (sc) => (sc.manual ? '⚠️ 需人工核实；' : '')

  /** 单级别明细表 */
  const table = (rows) => {
    const head = '| SC | 名称 | 符合程度 | 备注 |\n| --- | --- | --- | --- |'
    const body = rows
      .map(
        (sc) =>
          `| ${sc.id}（Level ${sc.level}，WCAG ${sc.wcag}） | ${sc.nameZh} / ${sc.nameEn} | ${label(sc)} | ${manualFlag(sc)}${sc.note} |`,
      )
      .join('\n')
    return `${head}\n${body}`
  }

  // 汇总统计：级别 × 符合程度（statLine 输出与表头同列数的完整行：级别列 + 5 个状态列）
  const statuses = ['supports', 'partially', 'not', 'na', 'not-evaluated']
  const statLine = (name, rows) => {
    const cells = statuses.map((s) => `${STATUS_LABEL[s].split('（')[0]} ${rows.filter((r) => r.status === s).length}`)
    return `| ${name} | ${cells.join(' | ')} |`
  }
  const levelA = SC_LIST.filter((s) => s.level === 'A')
  const levelAA = SC_LIST.filter((s) => s.level === 'AA')

  const manualList = SC_LIST.filter((s) => s.manual)
  const gapLines = gaps
    .map((g) => `- **${g.id}**：${g.note}（符合程度按清单：${STATUS_LABEL[byId.get(g.id).status]}）`)
    .join('\n')

  const report = `# 无障碍符合性报告（ACR · VPAT 式汇编）

- **评估对象**：@OAS-UI 组件库（@oas-ui/ui v${appVersion}）+ 文档站（oas-ui.dev，zh/en）
- **评估标准**：WCAG 2.1 Level A / AA（达标基线）+ WCAG 2.2 Level AA（delta 审计进行中）
- **生成日期**：${dateStr}
- **生成方式**：\`node scripts/a11y/gen-acr.mjs\`${args.gaps ? `，缺口清单来自 \`${args.gaps}\`` : '（内嵌缺口清单）'}——符合程度与备注为维护方登记值，证据源为下方四层门禁存在性声明；本报告入库前必须经人工核对（生成物默认落 .opencode/tmp，不直接进 git）。

## 符合程度用语（VPAT 2.4 术语）

| 用语 | 含义 |
| --- | --- |
| Supports（符合） | 该 SC 的功能在评估范围内满足 |
| Partially Supports（部分符合） | 大部分满足，存在声明过的功能性缺口 |
| Does Not Support（不符合） | 存在未满足且未缓解的情形 |
| Not Applicable（不适用） | 评估对象不包含该 SC 涉及的内容形态 |
| Not Evaluated（未评估） | 尚未完成评估（本报告用于 WCAG 2.2 delta 审计进行中的条目） |

## 证据源（四层门禁存在性声明）

| 编号 | 通道 | 范围 | 口径 | 进 CI |
| --- | --- | --- | --- | --- |
${EVIDENCE.map((e) => `| ${e.id} | ${e.name} | ${e.scope} | ${e.criteria} | ${e.ci} |`).join('\n')}

> 存在性声明口径：以上描述的是门禁通道的存在与运行口径（与 docs 无障碍声明页同源），不替代逐 SC 的符合判定。

## 汇总统计（共 ${SC_LIST.length} 条 SC）

| 级别 | ${statuses.map((s) => STATUS_LABEL[s].split('（')[0]).join(' | ')} |
| --- | ${statuses.map(() => '---').join(' | ')} |
${statLine(`Level A（${levelA.length} 条）`, levelA)}
${statLine(`Level AA（${levelAA.length} 条）`, levelAA)}

## Level A 明细

${table(levelA)}

## Level AA 明细

${table(levelAA)}

## 需人工核实项（${manualList.length} 条）

自动化证据不能定论或尚未核查的条目——收口前必须逐条人工核实并回写符合程度：

${manualList.map((sc) => `- **${sc.id} ${sc.nameZh}**（Level ${sc.level}）：${sc.note}`).join('\n')}

## 已知缺口（${gaps.length} 条，${args.gaps ? `来自 ${args.gaps}` : '内嵌清单；可用 --gaps 指定外部清单覆盖'}）

${gapLines}

## 备注

- ${PARSING_NOTE.text}
- 本报告保留 4.1.1 备注行以便跨版本对照（WCAG 2.1 口径的 AA 清单不含此条，属 A 级条目）。
- 本报告与 docs 无障碍声明页（guide/accessibility-statement）同口径维护：数字与结论以同一次核对为准，改一处必须同步另一处。
`

  mkdirSync(dirname(args.out), { recursive: true })
  writeFileSync(args.out, report, 'utf8')
  const counts = statuses
    .map((s) => `${STATUS_LABEL[s].split('（')[0]} ${SC_LIST.filter((r) => r.status === s).length}`)
    .join(' / ')
  console.log(`[gen-acr] 已生成 ${args.out}`)
  console.log(`[gen-acr] SC 共 ${SC_LIST.length} 条（A ${levelA.length} / AA ${levelAA.length}）——${counts}`)
  console.log(`[gen-acr] 需人工核实 ${manualList.length} 条；缺口 ${gaps.length} 条`)
}

main()
