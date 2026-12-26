---
description: 步骤驱动的表单流程编排组件：步骤头 + 进度（「第 n / m 步」）+ 每步内容面板 + 单步校验门控。适合向导式表单 / 问卷 / 多步结算等场景。
---

# Questionnaire 多步问答

步骤驱动的表单流程编排组件：步骤头 + 进度（「第 n / m 步」）+ 每步内容面板 + 单步校验门控。适合向导式表单 / 问卷 / 多步结算等场景。校验复用 `oas-form` 内核——**每步面板内放一个 `<oas-form>`**，下一步前对当前步校验、未过不放行；回退不校验、面板常驻不卸载（已填值保留）。

> 边界：线性门控 + 可选步跳过 + `oas-before-change` 宿主自定义跳转 + 两条条件分支通道（**声明式** `steps[].when` / `goto`，与 `oas-schema-form` 同一套受限表达式引擎；**宿主组合** `hidden` 数据位 + `oas-values-change`）——两条通道正交，宿主显式 `hidden` 优先。起始页/完成页暂不内置；草稿持久化请用 `current` + `getValues()` 自行实现。

## 基础用法

`steps` 传步骤数组（`{ key?, title, description?, optional?, hidden? }`），每步内容经命名插槽关联：有 `key` 用 `slot="step-<key>"`，无 `key` 用 `slot="step-<index>"`。末步主按钮自动变为「完成」，点击重校全部参与步后派发 `oas-submit`（`detail.values` 为跨步汇总值）。**取值与校验同口径**——只含「参与步」（非 `hidden` 且未被跳过的步）；需全量数据的宿主可读取各面板内的 `oas-form` 自行汇总。

<DemoBlock title="基础多步问答">
  <oas-questionnaire id="q-basic" style="width: 100%; max-width: 560px" steps='[{"key":"info","title":"收货信息","description":"填写收货人"},{"key":"pay","title":"支付方式","description":"选择支付渠道"},{"key":"done","title":"确认提交"}]'>
    <oas-form slot="step-info" rules='{"receiver":[{"required":true,"message":"请输入收货人"}]}'>
      <oas-input name="receiver" placeholder="收货人姓名（必填）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-pay" initial-values='{"channel":"alipay"}'>
      <oas-radio-group name="channel">
        <oas-radio value="alipay">支付宝</oas-radio>
        <oas-radio value="wechat">微信支付</oas-radio>
      </oas-radio-group>
    </oas-form>
    <oas-form slot="step-done">
      <p style="color: var(--oas-color-text-secondary); margin: 0">信息确认无误后，点击「完成」提交。</p>
    </oas-form>
  </oas-questionnaire>
  <span id="q-basic-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 单步校验门控

下一步前对当前步 `oas-form` 校验（委托其 `validate()`），未过不放行并派发 `oas-step-validate`（`detail: { index, key?, valid, errors }`）；回退不校验（不会被错误困在当前步）。`validation="false"` 关闭门控（纯导航）。

> 步骤内容只要求「实现 `getValues()` / `validate()` 契约」的元素（duck-typed），不限定为 `oas-form`——也可以用 `oas-schema-form` 等自带同一契约的复合表单，整份问卷纯 JSON 驱动。组合写法见 [SchemaForm · 与 Questionnaire 组合](./schema-form.md#与-questionnaire-组合)。

<DemoBlock title="未填不放行">
  <oas-questionnaire id="q-gate" style="width: 100%; max-width: 480px" steps='[{"title":"联系方式"},{"title":"完成"}]'>
    <oas-form slot="step-0" rules='{"phone":[{"required":true,"message":"请输入手机号"},{"pattern":"^1\\d{10}$","message":"手机号格式不正确"}]}'>
      <oas-input name="phone" placeholder="手机号（必填）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-1">
      <p style="color: var(--oas-color-text-secondary); margin: 0">校验通过后才能到达这一步。</p>
    </oas-form>
  </oas-questionnaire>
  <span id="q-gate-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 可选步跳过

步骤声明 `optional: true` 后，导航区出现「跳过本步」按钮：跳过不触发校验、直接前进，派发 `oas-skip`（`detail: { index, key? }`）。被跳过的步**退出参与步集合**——其值不进 `getValues()` / `oas-submit`、也不再参与提交重校；重新回到该步（回退 / 头部点击 / `goto()`）即恢复参与，`reset()` 清全部跳过记录。

<DemoBlock title="可选步（Skip）">
  <oas-questionnaire id="q-skip" style="width: 100%; max-width: 480px" steps='[{"title":"基本信息"},{"key":"invite","title":"邀请码","optional":true,"description":"没有可跳过"},{"title":"完成"}]'>
    <oas-form slot="step-0" rules='{"nickname":[{"required":true,"message":"请输入昵称"}]}'>
      <oas-input name="nickname" placeholder="昵称（必填）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-invite">
      <oas-input name="invite" placeholder="邀请码（可留空）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-2">
      <p style="color: var(--oas-color-text-secondary); margin: 0">最后一步。</p>
    </oas-form>
  </oas-questionnaire>
  <span id="q-skip-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 宿主拦截跳步（oas-before-change）

任何跳步（按钮 / 头部点击 / `next()` / `prev()` / `goto()` / 跳过）前派发可取消事件 `oas-before-change`（`detail: { index, key?, from }`），宿主 `preventDefault()` 可否决——也是自定义分支跳转的挂点。`linear="false"` 关闭线性禁跳后，头部任意步可点。

<DemoBlock title="preventDefault 否决跳步">
  <oas-questionnaire id="q-veto" linear="false" style="width: 100%; max-width: 520px" steps='[{"title":"第一步"},{"title":"第二步"},{"title":"确认页"}]'>
    <oas-form slot="step-0"><p style="margin: 0">第一步内容</p></oas-form>
    <oas-form slot="step-1"><p style="margin: 0">第二步内容</p></oas-form>
    <oas-form slot="step-2"><p style="margin: 0">确认页（演示中被宿主拦截，进不来）</p></oas-form>
  </oas-questionnaire>
  <span id="q-veto-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 条件分支（按答案跳步）

条件分支有两种正交通道：

1. **声明式**（推荐）：`steps` 条目写 `when` 表达式，条件不成立即自动隐藏该步——见下一节「声明式条件与跳转」；
2. **宿主组合**：宿主监听 `oas-values-change` 拿到答案，按业务规则改写 `steps` 翻转 `hidden` 位即生效——被隐藏步退出头部与进度、`next()` 自动跳过、其值退出取值与校验口径。若翻转的是用户所在步，组件自动把 `current` 对齐到最近可见步并派发 `oas-change`（宿主无需再手动跳转）。分支规则极复杂或需要跨系统决策时走这条：规则可单测、可在 `oas-before-change` 里再 veto。

两条通道**正交**：`hidden: true` 恒隐藏（宿主优先），条件只决定「未被宿主显式隐藏」的步。

> 下方 demo 故意用 `conditions="false"` 关掉引擎，同时给「发票信息」步写了一条 `when`：因为引擎关闭，这条条件**不生效**（该步恒显示），分支完全由宿主的 `hidden` 位决定——这就是「完全由宿主控制分支」的写法。去掉 `conditions` 属性再作答一次，即可对比两种通道的差别。

<DemoBlock title="按答案隐藏/恢复步骤（宿主组合通道 · 条件引擎关闭）">
  <oas-questionnaire id="q-cond" conditions="false" style="width: 100%; max-width: 520px" steps='[{"key":"need","title":"是否开票"},{"key":"invoice","title":"发票信息","when":"{need} == \"no\""},{"key":"done","title":"确认提交"}]'>
    <oas-form slot="step-need" initial-values='{"need":"yes"}'>
      <oas-radio-group name="need">
        <oas-radio value="yes">需要开票</oas-radio>
        <oas-radio value="no">不需要</oas-radio>
      </oas-radio-group>
    </oas-form>
    <oas-form slot="step-invoice" rules='{"title":[{"required":true,"message":"请输入发票抬头"}]}'>
      <oas-input name="title" placeholder="发票抬头（必填）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-done">
      <p style="color: var(--oas-color-text-secondary); margin: 0">最后一步。</p>
    </oas-form>
  </oas-questionnaire>
  <span id="q-cond-output" style="display: block; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 声明式条件与跳转（when / goto）

`steps` 条目可直接写条件表达式，求值复用 `oas-schema-form` 的受限表达式引擎（同一套冻结语法：`{字段路径}` 取值、`== != > >= < <=`、`&& || !`、`in` / `contains()` 与文本 / 数学函数库；不引第三方依赖）：

- `when`：条件不成立 → 该步自动隐藏（头部项、进度总数、导航、取值与校验一律按隐藏口径，`next()` 自动跳过）。表达式读取**跨步汇总答案**（含隐藏步——面板常驻、值保留）；作答变化时按依赖路径定向重算，未命中依赖的字段变化不触发整树重算。
- `goto`：前进时按条件跳转——`{ when, target }`（`target` 为 0 起索引或步骤 `key`），或直接写 `target` 简写（条件恒成立）。命中且切步成功（未被 `oas-before-change` 否决）后派发 `oas-goto`（`detail: { index, key?, from, target }`）；跳转仍走单步校验与 `oas-before-change`（可 veto）。目标步被条件隐藏时落到其后最近的可见步。
- `conditions="false"`：关闭引擎，`when` / `goto` 全部失效，仅认宿主 `hidden`（完全由宿主控制分支时用）。
- 与宿主 `hidden` **正交**：`hidden: true` 恒隐藏（宿主优先），`hidden: false` / 缺省才由 `when` 决定。
- 容错：表达式语法错 / 未知函数一次性 `devWarn`，该条降级（`when` 不生效 = 步骤可见、`goto` 不跳转），不连坐其它步骤；宿主在 `oas-change` 里回写 `current` / 答案形成同步回环时，级联 8 轮截断并告警（不死循环）。

> 步骤内容里的 `oas-schema-form` 值变化同样驱动 `when`——步骤内容只要是「实现 `getValues()` / `validate()` 且派发 `oas-values-change`」的 duck-typed 元素即可。

<DemoBlock title="when 条件步 + goto 直达（换选项观察步骤数与跳转）">
  <oas-questionnaire
    id="q-when"
    style="width: 100%; max-width: 560px"
    steps='[{"key":"extend","title":"是否延保","goto":{"when":"{extend} == \"no\"","target":"done"}},{"key":"warranty","title":"延保方案","when":"{extend} == \"yes\""},{"key":"invoice","title":"发票信息"},{"key":"done","title":"完成"}]'
  >
    <oas-form slot="step-extend" initial-values='{"extend":"yes"}'>
      <oas-radio-group name="extend">
        <oas-radio value="yes">需要延保</oas-radio>
        <oas-radio value="no">不需要（点「下一步」直达完成）</oas-radio>
      </oas-radio-group>
    </oas-form>
    <oas-form slot="step-warranty" rules='{"years":[{"required":true,"message":"请选择延保年限"}]}'>
      <oas-radio-group name="years">
        <oas-radio value="1">1 年</oas-radio>
        <oas-radio value="2">2 年</oas-radio>
        <oas-radio value="3">3 年</oas-radio>
      </oas-radio-group>
    </oas-form>
    <oas-form slot="step-invoice">
      <p style="color: var(--oas-color-text-secondary); margin: 0">发票信息（选填，点「下一步」直达完成）。</p>
    </oas-form>
    <oas-form slot="step-done">
      <p style="color: var(--oas-color-text-secondary); margin: 0">完成。</p>
    </oas-form>
  </oas-questionnaire>
  <span id="q-when-output" style="display: block; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 评分汇总（score-rules）

`score-rules` 传**规则列表** `[{ when, score }]`：条件成立即把分值累加进总分。规则只有这一种形态——「字段 → 每选项分值」的映射等价于若干条 `{ when: "{字段} == \"选项\"", score: n }`，因此不另设一套语法。

- **只读 property `score`**：读即按当前跨步答案（含隐藏步答案——面板常驻、值保留）求和，永远是最新值；
- **事件 `oas-score`**：作答变化后派发（`detail: { score }`），80 ms 防抖合并连续作答；分数未变化不派发；`score-rules` 变更静默（改规则后宿主自行读取 property）；
- **引擎只算不渲染**：分数展示、题型组合（`oas-rate` / `oas-slider` / 选项组等既有件）全由宿主决定，本组件不内置题型；
- 非法规则（非对象 / `when` 非字符串 / `score` 非数值 / 表达式语法错）逐条跳过并一次性 `devWarn`，不连坐其它规则；表达式求值抛错（宿主函数）按条件不成立处理。

<DemoBlock title="评分汇总（作答后看总分与 oas-score 事件）">
  <oas-questionnaire
    id="q-score"
    style="width: 100%; max-width: 560px"
    score-rules='[{"when":"{satisfaction} == \"5\"","score":5},{"when":"{satisfaction} == \"4\"","score":3},{"when":"{recommend} == \"yes\"","score":2}]'
    steps='[{"key":"s","title":"满意度"},{"key":"r","title":"是否推荐"},{"key":"done","title":"完成"}]'
  >
    <oas-form slot="step-s">
      <oas-radio-group name="satisfaction">
        <oas-radio value="5">非常满意</oas-radio>
        <oas-radio value="4">满意</oas-radio>
        <oas-radio value="1">不满意</oas-radio>
      </oas-radio-group>
    </oas-form>
    <oas-form slot="step-r">
      <oas-radio-group name="recommend">
        <oas-radio value="yes">愿意推荐</oas-radio>
        <oas-radio value="no">暂不推荐</oas-radio>
      </oas-radio-group>
    </oas-form>
    <oas-form slot="step-done">
      <p style="color: var(--oas-color-text-secondary); margin: 0">点击「完成」查看汇总分数。</p>
    </oas-form>
  </oas-questionnaire>
  <oas-space align="center" style="margin-top: var(--oas-space-3)">
    <oas-button id="q-score-read">读取 score</oas-button>
    <span id="q-score-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  </oas-space>
</DemoBlock>

## 切换动画（animated）

`animated` 开启题目切换过渡：新面板按导航方向滑入 + 淡入（前进自行尾侧、后退自行首侧；只动 transform/opacity，合成器友好）；`prefers-reduced-motion: reduce` 用户自动降级为无动画。时长经 CSS 变量 `--oas-questionnaire-anim-duration` 覆盖（缺省 `--oas-transition-base`）；RTL 布局下滑入方向自动镜像。

<DemoBlock title="animated 切换过渡（点下一步/上一步观察滑入方向）">
  <oas-questionnaire id="q-anim" animated style="width: 100%; max-width: 520px" steps='[{"title":"第一步"},{"title":"第二步"},{"title":"第三步"}]'>
    <oas-form slot="step-0"><p style="margin: 0">点「下一步」：本面板按导航方向滑入 + 淡入。</p></oas-form>
    <oas-form slot="step-1"><p style="margin: 0">前进与后退的滑入方向相反；回到第一步用「上一步」观察。</p></oas-form>
    <oas-form slot="step-2"><p style="margin: 0">最后一步。</p></oas-form>
  </oas-questionnaire>
  <span style="display: flex; margin-top: 8px">
    <oas-button id="q-anim-reset">reset()</oas-button>
  </span>
</DemoBlock>

## 键盘快捷导航（shortcuts）

`shortcuts` 开启键盘切步：**Alt+←/→** 在组件内任何位置（含输入框内）切上/下一步，并吞掉默认行为（防浏览器历史导航）；**裸 ←/→**（无修饰键）仅在焦点不在输入框/文本域/可编辑区等控件时切步（不劫持光标与控件自身键盘），点击面板空白处焦点落在组件容器上同样可达。触发走与按钮相同的门控链路（当前步未过校验不放行）；物理方向映射（→ 前进 / ← 后退），RTL 不镜像，与浏览器历史键惯例一致。

<DemoBlock title="shortcuts 键盘切步（点进组件内按 Alt+←/→ 试试）">
  <oas-questionnaire id="q-kbd" shortcuts style="width: 100%; max-width: 520px" steps='[{"title":"第一步"},{"title":"第二步"},{"title":"第三步"}]'>
    <oas-form slot="step-0"><oas-input name="k1" placeholder="输入框内按 Alt+→ 也能切步" style="width: 260px"></oas-input></oas-form>
    <oas-form slot="step-1"><p style="margin: 0">焦点在面板空白处时，裸 ←/→ 也能切步。</p></oas-form>
    <oas-form slot="step-2"><p style="margin: 0">最后一步。</p></oas-form>
  </oas-questionnaire>
  <span id="q-kbd-output" style="display: block; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 受控 current 与方法

`current` 双向：内部跳步写回属性，外部设置即时同步。命令式方法 `next()` / `prev()` / `goto(index)` / `validate()` / `submit()` / `getValues()` / `reset()` 覆盖全部导航与取值场景。

> 事件命名提示：步骤面板内字段自身的 `oas-change` / `oas-input` 等事件会冒泡穿出 questionnaire。字段 `oas-change` 与切步 `oas-change` **同名**——监听切步时请按 `detail.index` 过滤（字段事件不含 `index`）；字段值变化推荐监听 `oas-values-change`（`detail: { name, value, values }`）。

<DemoBlock title="外部控制与取值">
  <oas-questionnaire id="q-ctrl" style="width: 100%; max-width: 480px" steps='[{"key":"a","title":"甲步"},{"key":"b","title":"乙步"},{"key":"c","title":"丙步"}]'>
    <oas-form slot="step-a" rules='{"va":[{"required":true,"message":"请填写字段 A"}]}'>
      <oas-input name="va" placeholder="字段 A（必填）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-b" rules='{"vb":[{"required":true,"message":"请填写字段 B"}]}'>
      <oas-input name="vb" placeholder="字段 B（必填）" style="width: 240px"></oas-input>
    </oas-form>
    <oas-form slot="step-c">
      <oas-input name="vc" placeholder="字段 C（选填）" style="width: 240px"></oas-input>
    </oas-form>
  </oas-questionnaire>
  <oas-space style="margin-top: 16px; display: flex; flex-wrap: wrap">
    <oas-button id="q-ctrl-prev">prev()</oas-button>
    <oas-button id="q-ctrl-next" type="primary">next()</oas-button>
    <oas-button id="q-ctrl-goto">goto(2)</oas-button>
    <oas-button id="q-ctrl-validate">validate()</oas-button>
    <oas-button id="q-ctrl-values">getValues()</oas-button>
    <oas-button id="q-ctrl-reset">reset()</oas-button>
  </oas-space>
  <span id="q-ctrl-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 进度形态

`progress-variant` 三档：`both`（默认，文本 + 进度条）/ `text`（只留「第 n / m 步」）/ `bar`（只留进度条）；`progress="false"` 整体隐藏。进度条走 `role="progressbar"` + `aria-valuenow/min/max`，读屏可朗读。

<DemoBlock title="progress-variant 三档 + 隐藏">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-questionnaire progress-variant="both" steps='[{"title":"甲"},{"title":"乙"},{"title":"丙"}]' current="1">
      <oas-form slot="step-0"><p style="margin: 0">both（默认）</p></oas-form>
      <oas-form slot="step-1"><p style="margin: 0">文本 + 进度条</p></oas-form>
      <oas-form slot="step-2"><p style="margin: 0">丙</p></oas-form>
    </oas-questionnaire>
    <oas-questionnaire progress-variant="text" steps='[{"title":"甲"},{"title":"乙"},{"title":"丙"}]' current="1">
      <oas-form slot="step-0"><p style="margin: 0">text</p></oas-form>
      <oas-form slot="step-1"><p style="margin: 0">只留进度文本</p></oas-form>
      <oas-form slot="step-2"><p style="margin: 0">丙</p></oas-form>
    </oas-questionnaire>
    <oas-questionnaire progress-variant="bar" steps='[{"title":"甲"},{"title":"乙"},{"title":"丙"}]' current="1">
      <oas-form slot="step-0"><p style="margin: 0">bar</p></oas-form>
      <oas-form slot="step-1"><p style="margin: 0">只留进度条</p></oas-form>
      <oas-form slot="step-2"><p style="margin: 0">丙</p></oas-form>
    </oas-questionnaire>
  </oas-space>
</DemoBlock>

## 回退值保留与重置

面板常驻不卸载（仅切 `hidden`）：前进再回退，已填值不丢。`reset()` 全部步骤回到初始值、清错误态、回第一步，不派发事件。

<DemoBlock title="回退不丢值 + reset()">
  <oas-questionnaire id="q-keep" style="width: 100%; max-width: 480px" steps='[{"title":"第一步"},{"title":"第二步"}]'>
    <oas-form slot="step-0" rules='{"ka":[{"required":true,"message":"请填写"}]}' initial-values='{"ka":"预填值"}'>
      <oas-input name="ka" placeholder="字段（initial-values 预填，改掉试试）" style="width: 280px"></oas-input>
    </oas-form>
    <oas-form slot="step-1">
      <p style="color: var(--oas-color-text-secondary); margin: 0">点「上一步」回到第一步，已改的值还在。</p>
    </oas-form>
  </oas-questionnaire>
  <span style="display: flex; margin-top: 8px">
    <oas-button id="q-keep-reset">reset()</oas-button>
  </span>
  <span id="q-keep-output" style="display: block; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 自定义导航区（hide-header / hide-nav）

`hide-header` / `hide-nav` 隐藏内置步骤头 / 导航区，宿主可完全自组合（进度与面板仍由组件驱动）。

<DemoBlock title="hide-nav + 外部按钮驱动">
  <oas-questionnaire id="q-bare" hide-nav style="width: 100%; max-width: 480px" steps='[{"title":"甲"},{"title":"乙"}]'>
    <oas-form slot="step-0"><p style="margin: 0">内置导航已隐藏</p></oas-form>
    <oas-form slot="step-1"><p style="margin: 0">由外部按钮驱动</p></oas-form>
  </oas-questionnaire>
  <oas-space style="margin-top: 12px; display: flex">
    <oas-button id="q-bare-prev">上一步</oas-button>
    <oas-button id="q-bare-next" type="primary">下一步</oas-button>
  </oas-space>
  <span id="q-bare-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 纯导航模式（validation / progress / hide-header）

`validation="false"` 关闭单步门控（纯导航，未填也放行）；`progress="false"` 隐藏进度区；`hide-header` 隐藏内置步骤头。三者可独立开启，也可组合成极简流程（只剩面板与导航按钮）。

<DemoBlock title="纯导航：无门控 / 无进度 / 无头部">
  <oas-questionnaire id="q-bare-nav" hide-header progress="false" validation="false" style="width: 100%; max-width: 480px" steps='[{"title":"甲步"},{"title":"乙步"}]'>
    <oas-form slot="step-0" rules='{"bv":[{"required":true,"message":"纯导航模式不拦截必填"}]}'>
      <oas-input name="bv" placeholder="必填字段（纯导航不拦截）" style="width: 260px"></oas-input>
    </oas-form>
    <oas-form slot="step-1">
      <p style="color: var(--oas-color-text-secondary); margin: 0">未填也能到达本步（门控已关闭）。</p>
    </oas-form>
  </oas-questionnaire>
  <span id="q-bare-nav-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  // 基础用法：提交汇总回显
  const basicOut = document.getElementById('q-basic-output')
  document.getElementById('q-basic')?.addEventListener('oas-submit', (e) => {
    basicOut.textContent = `oas-submit: ${JSON.stringify(e.detail.values)}`
  })
  document.getElementById('q-basic')?.addEventListener('oas-change', (e) => {
    // 内层字段的 oas-change 会冒泡穿出且与切步事件同名：只处理带 index 的切步事件
    if (typeof e.detail?.index !== 'number') return
    message.info(`已到第 ${e.detail.index + 1} 步`)
  })

  // 门控：拦截反馈
  const gateOut = document.getElementById('q-gate-output')
  document.getElementById('q-gate')?.addEventListener('oas-step-validate', (e) => {
    const { valid, errors } = e.detail
    gateOut.textContent = valid
      ? '校验通过，已放行'
      : `门控拦截：${Object.values(errors).join('；')}`
  })

  // 跳过：oas-skip 反馈
  const skipOut = document.getElementById('q-skip-output')
  let skipJustNow = false
  document.getElementById('q-skip')?.addEventListener('oas-skip', (e) => {
    skipJustNow = true
    skipOut.textContent = `已跳过第 ${e.detail.index + 1} 步（未触发校验）`
  })
  document.getElementById('q-skip')?.addEventListener('oas-change', (e) => {
    // 内层字段 oas-change 同名冒泡：只处理带 index 的切步事件
    if (typeof e.detail?.index !== 'number') return
    // 跳过引起的切步保留「已跳过」反馈（change 紧随 skip 同步到达，不覆盖）
    if (skipJustNow) {
      skipJustNow = false
      return
    }
    skipOut.textContent = '已进入下一步'
  })

  // before-change：否决进入确认页
  const vetoOut = document.getElementById('q-veto-output')
  document.getElementById('q-veto')?.addEventListener('oas-before-change', (e) => {
    if (e.detail.index === 2) {
      e.preventDefault()
      vetoOut.textContent = '宿主已否决：确认页请走完整流程（或在此实现自定义分支跳转）'
    }
  })

  // 切换动画：reset 提供重复观看入口
  document.getElementById('q-anim-reset')?.addEventListener('click', () => {
    document.getElementById('q-anim')?.reset()
  })

  // 条件分支：按答案翻转 hidden（宿主组合通道，无内建谓词引擎）
  const cond = document.getElementById('q-cond')
  const condOut = document.getElementById('q-cond-output')
  const condSteps = (invoiceHidden) =>
    JSON.stringify([
      { key: 'need', title: '是否开票' },
      // 引擎已关闭（conditions="false"）：这条 when 不生效，可见性只认宿主写的 hidden
      { key: 'invoice', title: '发票信息', when: '{need} == "no"', hidden: invoiceHidden },
      { key: 'done', title: '确认提交' },
    ])
  cond?.addEventListener('oas-values-change', (e) => {
    const need = e.detail?.values?.need
    if (need !== 'yes' && need !== 'no') return
    const hide = need === 'no'
    cond.setAttribute('steps', condSteps(hide))
    condOut.textContent = hide
      ? '已隐藏「发票信息」步：点「下一步」将自动跳过；选回「需要开票」即恢复'
      : '「发票信息」步已恢复显示'
  })

  // 声明式条件与跳转：when 切步反馈 + goto 命中反馈（goto 在切步成功后派发，覆盖前一条 change 文案）
  const whenOut = document.getElementById('q-when-output')
  document.getElementById('q-when')?.addEventListener('oas-goto', (e) => {
    whenOut.textContent = `goto 命中：第 ${e.detail.from + 1} 步 → 第 ${e.detail.index + 1} 步（中间可见步被跳过）`
  })
  document.getElementById('q-when')?.addEventListener('oas-change', (e) => {
    // 内层字段 oas-change 同名冒泡：只处理带 index 的切步事件
    if (typeof e.detail?.index !== 'number') return
    whenOut.textContent = `已到第 ${e.detail.index + 1} 步（条件步骤按答案自动显隐）`
  })

  // 评分汇总：oas-score 事件与只读 property 读取
  const scoreOut = document.getElementById('q-score-output')
  const scoreEl = document.getElementById('q-score')
  scoreEl?.addEventListener('oas-score', (e) => {
    scoreOut.textContent = `oas-score：${e.detail.score} 分（作答变化后 80ms 内派发）`
  })
  document.getElementById('q-score-read')?.addEventListener('click', () => {
    scoreOut.textContent = `score property：${scoreEl.score} 分`
  })

  // 键盘快捷导航：切步反馈
  document.getElementById('q-kbd')?.addEventListener('oas-change', (e) => {
    // 内层字段 oas-change 同名冒泡：只处理带 index 的切步事件
    if (typeof e.detail?.index !== 'number') return
    const out = document.getElementById('q-kbd-output')
    if (out) out.textContent = `键盘切步 → 第 ${e.detail.index + 1} 步`
  })

  // 受控与方法
  const ctrl = document.getElementById('q-ctrl')
  const ctrlOut = document.getElementById('q-ctrl-output')
  document.getElementById('q-ctrl-prev')?.addEventListener('click', () => {
    ctrlOut.textContent = `prev() → ${ctrl.prev() ? `第 ${Number(ctrl.getAttribute('current')) + 1} 步` : '无法再退'}`
  })
  document.getElementById('q-ctrl-next')?.addEventListener('click', () => {
    ctrl.next().then((ok) => {
      ctrlOut.textContent = ok ? `next() → 第 ${Number(ctrl.getAttribute('current')) + 1} 步` : '门控未过，留在本步'
    })
  })
  document.getElementById('q-ctrl-goto')?.addEventListener('click', () => {
    ctrlOut.textContent = `goto(2) → ${ctrl.goto(2) ? '已跳到丙步（直跳不校验）' : '无法跳转'}`
  })
  document.getElementById('q-ctrl-validate')?.addEventListener('click', () => {
    ctrl.validate().then((ok) => {
      ctrlOut.textContent = ok ? 'validate()：全部步通过' : 'validate()：存在未过步骤（看红字）'
    })
  })
  document.getElementById('q-ctrl-values')?.addEventListener('click', () => {
    ctrlOut.textContent = `getValues(): ${JSON.stringify(ctrl.getValues())}`
  })
  document.getElementById('q-ctrl-reset')?.addEventListener('click', () => {
    ctrl.reset()
    ctrlOut.textContent = 'reset()：已回第一步并清空（不派发事件）'
  })

  // 回退值保留 + reset
  const keep = document.getElementById('q-keep')
  const keepOut = document.getElementById('q-keep-output')
  keep?.addEventListener('oas-change', (e) => {
    // 内层字段 oas-change 同名冒泡：只处理带 index 的切步事件
    if (typeof e.detail?.index !== 'number') return
    keepOut.textContent = `当前第 ${e.detail.index + 1} 步`
  })
  document.getElementById('q-keep-reset')?.addEventListener('click', () => {
    keep.reset()
    keepOut.textContent = 'reset()：回到 initial-values 预填值'
  })

  // hide-nav 外部驱动
  const bare = document.getElementById('q-bare')
  const bareOut = document.getElementById('q-bare-output')
  const syncBare = () => {
    bareOut.textContent = `当前第 ${Number(bare.getAttribute('current')) + 1} / 2 步`
  }
  document.getElementById('q-bare-prev')?.addEventListener('click', () => {
    bare.prev()
    syncBare()
  })
  document.getElementById('q-bare-next')?.addEventListener('click', () => {
    bare.next().then(syncBare)
  })
  syncBare()

  // 纯导航模式：切步反馈（无门控，必填留空也放行）
  const bareNavOut = document.getElementById('q-bare-nav-output')
  document.getElementById('q-bare-nav')?.addEventListener('oas-change', (e) => {
    if (typeof e.detail?.index !== 'number') return
    bareNavOut.textContent = `纯导航前进到第 ${e.detail.index + 1} 步`
  })
})
</script>

## API

### oas-questionnaire

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `animated` | 题目切换过渡（opt-in，存在且非 `"false"` 时开启）：新面板按导航方向滑入 + 淡入（只动 transform/opacity）；`prefers-reduced-motion: reduce` 自动降级为无动画；RTL 滑入方向自动镜像 | `boolean` | — |
| `conditions` | 步骤条件引擎开关（默认开，`conditions="false"` 关闭）：关闭后 `steps[].when` / `steps[].goto` 全部失效，只认宿主 `hidden` | `string` | `true` |
| `current` | 当前步索引（0 起，受控双向：内部跳步写回、外部设置即时同步）；非法值回落 0，越界夹取 | `string` | `0` |
| `finish-text` | 末步主按钮文案（覆盖 locale 缺省「完成」） | — | — |
| `hide-header` | 隐藏内置步骤头（宿主自组合） | `boolean` | — |
| `hide-nav` | 隐藏内置导航区（宿主自组合） | `boolean` | — |
| `linear` | 线性模式（默认开，`linear="false"` 关闭）：未来步头部禁点；关闭后任意步可点（仍走 oas-before-change 拦截） | `string` | `true` |
| `next-text` | 「下一步」按钮文案（覆盖 locale 缺省） | — | — |
| `prev-text` | 「上一步」按钮文案（覆盖 locale 缺省） | — | — |
| `progress` | 进度区显隐（`progress="false"` 隐藏） | `string` | `true` |
| `progress-variant` | 进度形态：`both`（默认，文本+进度条）/ `text` / `bar`；非法值回落 `both` | `string` | `both` |
| `score-rules` | 评分规则 JSON 数组 `[{ when, score }]`：条件成立即把 `score` 累加进总分（表达式读取跨步全量答案，含隐藏步）；非法规则逐条跳过并告警。只算不渲染，题型由宿主组合 | `string` | — |
| `shortcuts` | 键盘快捷导航（opt-in，存在且非 `"false"` 时开启）：`Alt+←/→` 在组件内任何位置切上/下一步（吞掉默认行为防浏览器历史导航）；裸 `←/→` 仅在焦点不在输入/可编辑控件时生效（不劫持光标） | `boolean` | — |
| `size` | 尺寸档位：`xs`/`small`/`medium`/`large`/`xl`（标题字号密度；非法值回落 medium + 告警一次（同值去重））；`sm`/`md`/`lg` 为等价别名 | `string` | `medium` |
| `skip-text` | 「跳过本步」按钮文案（覆盖 locale 缺省） | — | — |
| `steps` | 步骤数据 JSON `[{ key?, title, description?, optional?, hidden? }]`；非法/空回落 `[]` | `QuestionnaireStep[] \| string` | `[]` |
| `validation` | 单步校验门控（默认开，`validation="false"` 纯导航；`submit()` 不受此开关影响、始终重校） | `string` | `true` |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `score` | 当前总分（只读）：读即按 `score-rules` 与当前跨步答案（含隐藏步——面板常驻、值保留）求和，永远最新；引擎只算不渲染 | `number` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `next` | `next(): Promise<boolean>` | 下一步：单步校验门控（当前步 oas-form 未过不放行；无 form / validation="false" 放行）。 |
| `prev` | `prev(): boolean` | 上一步：不校验（对齐「回退不被校验挡住」惯例） |
| `goto` | `goto(index: number): boolean` | 直跳任意步：不走单步门控（与 next() 语义分离）；越界夹取、hidden 步向后解析 |
| `skipStep` | `skipStep(): boolean` | 跳过当前可选步：不校验直接前进（before-change 仍可拦截）。 |
| `validate` | `validate(): Promise<boolean>` | 校验全部参与步（非 hidden 且未跳过，不提交）：每步派发 oas-step-validate，返回是否全部通过。 |
| `submit` | `submit(): Promise<boolean>` | 提交：重校全部参与步（含早期步），全过才派发 oas-submit{values}（跨步汇总，仅参与步） |
| `getValues` | `getValues(): Record<string, unknown>` | 跨步值汇总（参与步口径，与 validateAll 同判据）：各参与步（非 hidden 且未跳过）的 |
| `reset` | `reset(): void` | 重置：全部步骤 form reset 回初始值（清错误态）、清值跟踪、清跳过记录、current 回 0。 |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-before-change` | 跳步前（按钮 / 头部点击 / next / prev / goto / 跳过）可取消；`detail: { index, key?, from }`，`preventDefault()` 否决本次跳转 |
| `oas-change` | 切步成功后；`detail: { index, key? }` |
| `oas-goto` | `steps[].goto` 条件命中且切步成功（未被 `oas-before-change` 否决）后派发；`detail: { index, key?, from, target }`（`target` 为步骤条目里声明的原始引用） |
| `oas-score` | 评分重算后派发（作答变化 80ms 防抖，分数未变不派发）；`detail: { score }`。规则变更静默，宿主改规则后自行读只读 property `score` |
| `oas-skip` | 跳过可选步时；`detail: { index, key? }`（跳过不触发校验；被跳过的步退出取值/校验口径，重新进入恢复） |
| `oas-step-validate` | 单步校验结束时；`detail: { index, key?, valid, errors }` |
| `oas-submit` | 末步完成（全部参与步校验通过）；`detail: { values }`（跨步汇总值，仅参与步——hidden / 已跳过步不计入） |
| `oas-values-change` | 内层 oas-form 值变化事件自然冒泡转发（`detail: { name, value, values }`，values 为该步快照）；跨步汇总视图用 getValues() |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| `step-<index>` | 步骤内容面板（无 key 的步骤按数组下标关联） |
| `step-<key>` | 步骤内容面板（有 key 的步骤）；面板内建议放一个 `<oas-form>` 承载该步字段与校验规则 |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-questionnaire-anim-duration`（派生） | 切步动画时长（animated 开启时生效） | `var(--oas-transition-base, 180ms)` |
| `--oas-questionnaire-nav-gap`（派生） | 导航区按钮间距 | `var(--oas-space-2)` |
| `--oas-questionnaire-progress-bar-bg`（派生） | 进度条填充色 | `var(--oas-color-primary)` |
| `--oas-questionnaire-progress-bg`（派生） | 进度条轨道底色 | `var(--oas-color-bg-hover)` |
