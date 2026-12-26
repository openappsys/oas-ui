---
description: 按钮组：将多个 oas-button 组合为一个选值组，相邻按钮圆角合并、hover 只亮当前项。
---

# ButtonGroup 按钮组

按钮组：将多个 `oas-button` 组合为一个选值组，相邻按钮圆角合并、hover 只亮当前项。

## 基本用法

<DemoBlock title="基础按钮组">
  <oas-button-group>
    <oas-button value="1">一月</oas-button>
    <oas-button value="2">二月</oas-button>
    <oas-button value="3">三月</oas-button>
  </oas-button-group>
</DemoBlock>

## 类型与尺寸透传

`type` / `size` 会统一透传给组内所有子按钮。`size` 支持 `xs` / `small` / `medium`（默认）/ `large` / `xl` 五档。

<DemoBlock title="类型与尺寸透传">
  <oas-button-group type="primary" size="large">
    <oas-button value="a">左</oas-button>
    <oas-button value="b">中</oas-button>
    <oas-button value="c">右</oas-button>
  </oas-button-group>
  <oas-button-group size="xs" style="margin-top: 8px">
    <oas-button value="a">超小</oas-button>
    <oas-button value="b">超小</oas-button>
    <oas-button value="c">超小</oas-button>
  </oas-button-group>
  <oas-button-group size="xl" style="margin-top: 8px">
    <oas-button value="a">超大</oas-button>
    <oas-button value="b">超大</oas-button>
    <oas-button value="c">超大</oas-button>
  </oas-button-group>
</DemoBlock>

## 变体与圆角透传

`variant` / `round` 与 `type` / `size` 一样统一透传给组内所有子按钮：组上设一次，子按钮统一应用。`variant` 支持 `solid`（默认）/ `outlined` / `dashed` / `filled` / `text` / `link` 六种形态，取值与 `oas-button` 一致；`round` 让子按钮呈胶囊圆角。

<DemoBlock title="变体与圆角透传">
  <oas-button-group variant="outlined">
    <oas-button value="a">描边</oas-button>
    <oas-button value="b">描边</oas-button>
    <oas-button value="c">描边</oas-button>
  </oas-button-group>
  <oas-button-group variant="dashed" type="primary" style="margin-top: 8px">
    <oas-button value="a">虚线</oas-button>
    <oas-button value="b">虚线</oas-button>
    <oas-button value="c">虚线</oas-button>
  </oas-button-group>
  <oas-button-group round style="margin-top: 8px">
    <oas-button value="a">选项 A</oas-button>
    <oas-button value="b">选项 B</oas-button>
    <oas-button value="c">选项 C</oas-button>
  </oas-button-group>
</DemoBlock>

## 单选

通过 `value` 声明当前选中项，点击派发 `oas-change`，detail 为 `{ value }`。

<DemoBlock title="单选选值组">
  <oas-button-group value="b" onoas-change="message.info('选中：' + event.detail.value)">
    <oas-button value="a">选项 A</oas-button>
    <oas-button value="b">选项 B</oas-button>
    <oas-button value="c">选项 C</oas-button>
  </oas-button-group>
</DemoBlock>

## 多选

加 `multiple` 开启多选，`value` 用逗号分隔多个选中值，点击派发 `oas-change`，detail 为 `{ value: [] }`。

<DemoBlock title="多选选值组">
  <oas-button-group multiple value="a,c">
    <oas-button value="a">标签 A</oas-button>
    <oas-button value="b">标签 B</oas-button>
    <oas-button value="c">标签 C</oas-button>
  </oas-button-group>
</DemoBlock>

## 可访问名称

`aria-label` 为按钮组容器设置可访问名称，屏幕阅读器将其朗读为一个按钮组；未设置时走内置 i18n「按钮组」。同页存在多个按钮组时，用名称区分它们。

<DemoBlock title="aria-label 可访问名称">
  <oas-button-group aria-label="视图切换" value="list">
    <oas-button value="list">列表视图</oas-button>
    <oas-button value="grid">网格视图</oas-button>
  </oas-button-group>
  <oas-button-group aria-label="结果导出" value="csv">
    <oas-button value="csv">导出 CSV</oas-button>
    <oas-button value="pdf">导出 PDF</oas-button>
  </oas-button-group>
</DemoBlock>

## 纵向

<DemoBlock title="纵向按钮组">
  <oas-button-group vertical>
    <oas-button value="up">置顶</oas-button>
    <oas-button value="mid">置中</oas-button>
    <oas-button value="down">置底</oas-button>
  </oas-button-group>
</DemoBlock>

## Spread 均分铺满

`spread` 让组内按钮等宽均分铺满容器宽度（移动端操作栏 / 表单底部按钮组的常见形态）。与 `type` / `size` / `variant` / `pill` 等组合使用。

<DemoBlock title="Spread 均分铺满">
  <oas-button-group spread type="primary">
    <oas-button value="confirm">确定</oas-button>
    <oas-button value="cancel">取消</oas-button>
  </oas-button-group>
  <oas-button-group spread pill style="margin-top: 8px">
    <oas-button value="a">选项 A</oas-button>
    <oas-button value="b">选项 B</oas-button>
    <oas-button value="c">选项 C</oas-button>
  </oas-button-group>
  <oas-button-group spread variant="outlined" style="margin-top: 8px">
    <oas-button value="save">保存</oas-button>
    <oas-button value="publish">发布</oas-button>
    <oas-button value="delete">删除</oas-button>
  </oas-button-group>
</DemoBlock>

## 禁用与混排

`disabled` 禁用整个组；组内无 `value` 属性的按钮为普通按钮，不参与选值。

<DemoBlock title="禁用与混排">
  <oas-button-group disabled>
    <oas-button value="1">已禁用</oas-button>
    <oas-button value="2">已禁用</oas-button>
  </oas-button-group>
  <oas-button-group>
    <oas-button value="save">保存</oas-button>
    <oas-button value="delete" type="danger">删除</oas-button>
    <oas-button>更多操作</oas-button>
  </oas-button-group>
</DemoBlock>

## Pill 胶囊形态

`pill` 让整个按钮组呈胶囊形态：首/尾按钮圆角使用 `--oas-radius-full`（999px），横向首左圆/尾右圆、纵向首上圆/尾下圆，中间按钮保持直角。

<DemoBlock title="Pill 胶囊形态">
  <oas-button-group pill value="a" onoas-change="message.info('选中：' + event.detail.value)">
    <oas-button value="a">选项 A</oas-button>
    <oas-button value="b">选项 B</oas-button>
    <oas-button value="c">选项 C</oas-button>
  </oas-button-group>
  <oas-button-group pill type="primary" style="margin-top: 8px">
    <oas-button value="prev">上一页</oas-button>
    <oas-button value="next">下一页</oas-button>
  </oas-button-group>
  <oas-button-group pill vertical class="bg-eq-pill" style="margin-top: 8px">
    <oas-button value="up">置顶</oas-button>
    <oas-button value="mid">置中</oas-button>
    <oas-button value="down">置底</oas-button>
  </oas-button-group>
  <oas-button-group pill vertical class="bg-eq-pill bg-vertical-text" style="margin-top: 8px">
    <oas-button value="up">置顶</oas-button>
    <oas-button value="mid">置中</oas-button>
    <oas-button value="down">置底</oas-button>
  </oas-button-group>
</DemoBlock>

<style>
/* 纵向胶囊的统一内边距：button 原生是「固定控件高 + 仅水平内边距」，纵向组里竖直留白明显小于
   水平留白（四周不相等）。放开固定高、给统一 padding，让文字四周留白一致。
   两个示例共用：第 3 个文字横排 → 钮 46×37；第 4 个文字竖排（writing-mode）→ 钮 37×46。 */
.bg-eq-pill oas-button::part(button) {
  height: auto;
  /* 目标尺寸下限：演示放开固定控件高后，盒高由行盒/内边距决定，字体度量差异大的环境
     （无中文字体的 CI runner）可能塌到 24px 以下——与 WCAG 2.5.8 目标尺寸一致的下限兜底 */
  min-height: 24px;
  min-width: 24px;
  padding: var(--oas-space-2);
}
/* 竖排文字变体：writing-mode 正立竖排（不旋转），尺寸由文字 + 同一份统一内边距决定。
   组内 -1px 贴合叠边走逻辑 margin-block-start，竖向书写下会错到物理右边、把右边界线裁掉，
   按物理上边补正。 */
.bg-vertical-text oas-button {
  writing-mode: vertical-rl;
}
.bg-vertical-text oas-button:not(:first-child) {
  margin-block-start: 0;
  margin-right: 0;
  margin-top: -1px;
}
/* 端钮外侧内边距取 space-4：文字不能"钻进"胶囊的弧形端里。弧深等于胶囊半宽（本例 23 / 18.5），
   但无需顶到弧深——文字顶行落到「弧深−4」处时，弧的边界内缩已 <0.5px（视觉上早就是直边），
   顶满只会白多出一截空端。内侧与左右保持 space-2：置顶下边距=左右、置底上边距=左右、置中四面相等。
   注：竖排（writing-mode: vertical-rl）下百分比内边距会让宿主固有高度算不出来（宿主不跟随内层
   按钮 → 标签重叠），故此处用固定值（横排本可用 50% 取半宽）。 */
.bg-eq-pill {
  --end-pad: var(--oas-space-4);
}
.bg-eq-pill oas-button:first-child::part(button) {
  padding-top: var(--end-pad);
}
.bg-eq-pill oas-button:last-child::part(button) {
  padding-bottom: var(--end-pad);
}
</style>

## 分隔符

组内可放 `<oas-button-group-separator>` 渲染一条分隔线：横向组为 1px 竖线、纵向组为 1px 横线（方向随组朝向自动同步）。分隔符贴合相邻按钮、不参与圆角合并，建议放在按钮 / 嵌套组之间。

<DemoBlock title="分隔符">
  <oas-button-group>
    <oas-button value="copy">复制</oas-button>
    <oas-button-group-separator></oas-button-group-separator>
    <oas-button value="cut">剪切</oas-button>
    <oas-button-group-separator></oas-button-group-separator>
    <oas-button value="paste">粘贴</oas-button>
  </oas-button-group>
  <oas-button-group vertical style="margin-top: 8px">
    <oas-button value="top">置顶</oas-button>
    <oas-button-group-separator></oas-button-group-separator>
    <oas-button value="middle">置中</oas-button>
    <oas-button-group-separator></oas-button-group-separator>
    <oas-button value="bottom">置底</oas-button>
  </oas-button-group>
</DemoBlock>

## 嵌套组

`oas-button-group` 内可再嵌 `oas-button-group`，嵌套组作为整体一项参与贴合与圆角合并：外层把首/尾圆角经 `--oas-button-group-start-radius` / `--oas-button-group-end-radius` 穿透给嵌套组首尾按钮。嵌套组作为整体独立管理内部按钮（外层 `type` / `size` 不透传），外层 `disabled` 会整体禁用嵌套组。

<DemoBlock title="嵌套组">
  <oas-button-group>
    <oas-button-group>
      <oas-button value="undo">撤销</oas-button>
      <oas-button value="redo">重做</oas-button>
    </oas-button-group>
    <oas-button-group-separator></oas-button-group-separator>
    <oas-button value="save">保存</oas-button>
    <oas-button-group-separator></oas-button-group-separator>
    <oas-button-group>
      <oas-button value="prev">上一页</oas-button>
      <oas-button value="next">下一页</oas-button>
    </oas-button-group>
  </oas-button-group>
</DemoBlock>

## 拆分按钮（Split Button）

button-group + `oas-dropdown split` 编排拆分按钮：主按钮触发 `oas-action`（执行主操作），箭头按钮展开下拉菜单（菜单选择走 `oas-select`）。

<DemoBlock title="拆分按钮（Split Button）">
  <oas-space size="small">
    <oas-dropdown split onoas-action="message.info('主按钮动作：保存')" onoas-select="message.info('选择：' + event.detail.value)" items='[{"label":"另存为","value":"save-as"},{"label":"导出 PDF","value":"pdf"},{"label":"删除","value":"delete","disabled":true}]'>
      <oas-button-group>
        <oas-button>保存</oas-button>
      </oas-button-group>
    </oas-dropdown>
    <oas-dropdown split onoas-action="message.info('主按钮动作：发布')" onoas-select="message.info('选择：' + event.detail.value)" items='[{"label":"定时发布","value":"scheduled"},{"label":"存草稿","value":"draft"}]'>
      <oas-button-group>
        <oas-button type="primary">发布</oas-button>
      </oas-button-group>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

## 组合用法

按钮组与浮层、输入框等现有组件编排组合。

<DemoBlock title="按钮 + 浮层">
  <oas-space size="small">
    <oas-button-group>
      <oas-button value="edit">编辑</oas-button>
      <oas-button value="copy">复制</oas-button>
    </oas-button-group>
    <oas-dropdown items='[{"label":"粘贴为纯文本","value":"paste-text"},{"label":"粘贴为引用","value":"paste-quote"}]'>
      <oas-button>粘贴</oas-button>
    </oas-dropdown>
    <oas-popover title="格式说明" content="支持 Markdown 快捷语法，回车发送。">
      <oas-button>?</oas-button>
    </oas-popover>
  </oas-space>
</DemoBlock>

<DemoBlock title="按钮 + 输入">
  <oas-space size="small">
    <oas-input placeholder="搜索关键词" style="width: 220px"></oas-input>
    <oas-button-group onoas-change="message.info('选中：' + event.detail.value)">
      <oas-button value="search">搜索</oas-button>
      <oas-button value="reset">重置</oas-button>
    </oas-button-group>
  </oas-space>
</DemoBlock>

<DemoBlock title="工具栏（多组组合）">
  <oas-flex gap="8px" align="center" style="padding: 8px; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
    <oas-button-group aria-label="文本格式">
      <oas-button value="bold">B</oas-button>
      <oas-button value="italic">I</oas-button>
      <oas-button value="underline">U</oas-button>
    </oas-button-group>
    <oas-button-group aria-label="对齐方式">
      <oas-button value="left">左对齐</oas-button>
      <oas-button value="center">居中</oas-button>
      <oas-button value="right">右对齐</oas-button>
    </oas-button-group>
    <oas-button-group aria-label="导出格式">
      <oas-button value="csv">CSV</oas-button>
      <oas-button value="pdf">PDF</oas-button>
    </oas-button-group>
  </oas-flex>
</DemoBlock>

## API

### oas-button-group

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 组容器可访问名称（默认走 i18n「按钮组」） | — | — |
| `disabled` | 禁用整个组 | `boolean` | — |
| `multiple` | 多选模式 | `boolean` | — |
| `pill` | 胶囊形态：组整体首尾大圆角（`--oas-radius-full` / `999px`） | — | — |
| `round` | 组级 round 圆角透传子按钮（组设一次，子按钮统一胶囊圆角） | `boolean` | — |
| `size` | 透传给子按钮的尺寸（子按钮等价接受 small/medium/large 与 sm/md/lg） | `string` | — |
| `spread` | 组内按钮 flex:1 均分铺满容器宽度（移动端操作栏/表单底部按钮组） | — | — |
| `type` | 透传给子按钮的类型 | `string` | — |
| `value` | 选中值（单选为单值，多选用逗号分隔） | `string` | — |
| `variant` | 组级 variant 形态透传子按钮（组设一次，子按钮统一应用） | `string` | — |
| `vertical` | 纵向堆叠，圆角合并方向改为上下 | `boolean` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-change` | 选中变化。单选 `detail: { value }`；多选 `detail: { value: [] }` |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 按钮组成员（`oas-button`） |

> 说明：子按钮通过 `value` 属性声明其选值；不带 `value` 的子按钮是普通按钮，不参与选值、不派发 `oas-change`。选中态通过子按钮 `aria-pressed` 表达，可用 `oas-button[aria-pressed='true']` 自定义选中样式。
