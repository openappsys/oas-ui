---
description: 全局配置的注入入口，统一管理包裹子树的 locale / size / theme / config / direction / z-index / disabled。
---

# ConfigProvider 全局配置

全局配置的注入入口，统一管理包裹子树的 `locale` / `size` / `theme` / `config` / `direction` / `z-index` / `disabled`。组件读取顺序：自身属性 > config-provider > 全局默认。

## Locale 注入

config-provider 的 `locale` 就近优先于全局 `setLocale()`：包裹内的组件用注入的 locale 翻译内置文案。

<DemoBlock title="Locale 切换">
  <oas-space>
    <oas-button type="primary" onclick="setCpLocale('zh-CN')">中文</oas-button>
    <oas-button onclick="setCpLocale('en')">English</oas-button>
  </oas-space>
  <oas-config-provider id="cp-locale" locale="zh-CN">
    <oas-space style="margin-top: 16px">
      <oas-empty></oas-empty>
      <oas-tag closable>可关闭标签</oas-tag>
      <oas-alert>这是一条警告提示</oas-alert>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

## Size 注入

包裹内组件的 `size` 未显式设置时走注入值；自身显式设置了 `size` 的组件仍以自身为准。`size` 支持 `xs` / `small` / `medium`（默认）/ `large` / `xl` 五档。

<DemoBlock title="Size 注入">
  <oas-space>
    <oas-button type="primary" onclick="setCpSize('xs')">超小</oas-button>
    <oas-button type="primary" onclick="setCpSize('small')">小号</oas-button>
    <oas-button onclick="setCpSize('medium')">中号</oas-button>
    <oas-button onclick="setCpSize('large')">大号</oas-button>
    <oas-button onclick="setCpSize('xl')">超大</oas-button>
  </oas-space>
  <oas-config-provider id="cp-size" size="medium" style="margin-top: 16px; display: block">
    <oas-space>
      <oas-button>注入按钮</oas-button>
      <oas-button size="small">自身小号</oas-button>
      <oas-tag>注入标签</oas-tag>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

## Theme 注入

config-provider 的 `theme` 会将实际生效主题写入自身 `data-theme`，包裹的子树（含 Shadow DOM）继承对应主题 token。`theme="system"` 跟随 `prefers-color-scheme`，同时保留 `theme="system"` 作为请求值；显式 `light` / `dark` / `high-contrast` / 自定义主题名行为不变，缺失或空 `theme` 仍删除局部 `data-theme` 并继承外层。

可选 `theme-storage-key` 用 localStorage 保存当前显式选择，JSON 形如 `{"theme":"system"}`（合法值为 `light` / `dark` / `system`）。仅在 `theme="system"` 首次连接时恢复存储：合法 `light` / `dark` 优先于系统默认值，重选 `system` 会保存该选择并重新跟随系统。无 key 不读写；坏值和存储异常安全降级。SSR 固定输出浅色，浏览器水合后按同一优先级校正；首屏防闪脚本见[主题指南](/guide/theming#系统主题与可选存储)。

<DemoBlock title="Theme 注入与跟随系统">
  <oas-space>
    <oas-button type="primary" onclick="setCpTheme('light')">浅色</oas-button>
    <oas-button onclick="setCpTheme('dark')">深色</oas-button>
    <oas-button onclick="setCpTheme('system')">跟随系统</oas-button>
  </oas-space>
  <oas-config-provider id="cp-theme" theme="system" theme-storage-key="oas-docs-config-theme" style="margin-top: 16px; display: block; padding: 16px; border-radius: 8px; background: var(--oas-color-bg)">
    <oas-space>
      <oas-button type="primary">主题按钮</oas-button>
      <oas-tag>跟随主题</oas-tag>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

## Config JSON 组件级默认配置

`config` 是组件级默认配置的通用通道：以 JSON 声明任意组件的默认属性（如 `{"oas-button":{"variant":"outlined"}}`），组件自身未显式设置时读取注入值。键格式为组件 tag + 属性名，就近读取、自身显式属性优先。

<DemoBlock title="Config JSON 注入 button variant">
  <oas-space>
    <oas-button type="primary" onclick="setCpConfig('outlined')">outlined 注入</oas-button>
    <oas-button type="primary" onclick="setCpConfig('filled')">filled 注入</oas-button>
    <oas-button onclick="setCpConfig('')">清除</oas-button>
  </oas-space>
  <oas-config-provider id="cp-config" style="margin-top: 16px; display: block">
    <oas-space>
      <oas-button type="primary">注入形态</oas-button>
      <oas-button>注入形态</oas-button>
      <oas-button variant="dashed">显式覆盖</oas-button>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

## Direction 全局方向

`direction` 设置时写入宿主 `dir` 属性：CSS `direction` 沿继承穿透 light/shadow 子树，组件（如 scroll-area 的 RTL 横向滚动转译）经注入值消费。浮层定位同样按方向镜像：`select` / `combobox` / `auto-complete` / `tree-select` / `date-picker` / `time-picker` / `mentions` 的 `start/end` 对齐在 RTL 下翻到书写起点一侧。方向解析顺序为「config-provider > 最近祖先 `dir` > `document.dir` > 当前 locale」——`ar` 语言包标注 `dir: 'rtl'`，切到 `ar` 即自动 RTL。

<DemoBlock title="Direction 全局方向">
  <oas-space>
    <oas-button type="primary" onclick="setCpDirection('rtl')">RTL</oas-button>
    <oas-button onclick="setCpDirection('ltr')">LTR</oas-button>
  </oas-space>
  <oas-config-provider id="cp-direction" direction="ltr" style="margin-top: 16px; display: block; padding: 16px; border-radius: 8px; background: var(--oas-color-bg)">
    <oas-space>
      <oas-tag>方向跟随注入</oas-tag>
      <oas-button>按钮</oas-button>
    </oas-space>
    <oas-scroll-area height="120" style="margin-top: 16px; display: block; width: 260px; border: 1px solid var(--oas-color-border); border-radius: 8px">
      <div style="width: 400px; padding: 8px">横向可滚内容区：RTL 下滚轮方向反转、横向滚动条位置镜像（scrollLeft 负值区间）。</div>
    </oas-scroll-area>
  </oas-config-provider>
</DemoBlock>

## z-index 浮层起始值

`z-index` 在宿主写入 `--oas-z-index-base`：子树内所有浮层（消息 / 通知 / 下拉 / 弹层等）在该起始值上按各自层级偏移叠加（`calc(var(--oas-z-index-base, 0) + var(--oas-z-X, <层默认值>))`）——整体抬升的同时保持层间顺序（tooltip 仍在 modal 之上）。

<DemoBlock title="z-index 浮层起始值">
  <oas-space style="margin-bottom: 12px">
    <oas-button type="primary" onclick="setCpZ(5000)">起始值 5000</oas-button>
    <oas-button onclick="setCpZ('')">重置默认</oas-button>
  </oas-space>
  <oas-config-provider id="cp-z" style="display: block">
    <oas-app>
      <oas-space>
        <oas-button type="primary" onclick="zMsg()">消息</oas-button>
        <oas-tooltip content="浮层起始值生效">悬停提示</oas-tooltip>
      </oas-space>
    </oas-app>
  </oas-config-provider>
</DemoBlock>

## 全局禁用

`disabled` 开启后，子树内已接入禁用注入的表单族控件（button / input / select / checkbox / switch 等）在未显式设置 `disabled` 时统一禁用；控件自身显式 `disabled` 恒禁（不冲突）。两个豁免通道：

- **`disabled-skip`（组件级）**：单个控件逃逸全局禁用（如禁用表单区里仍可点的帮助链接 / 重置按钮）——逃逸语义即「不读注入」
- **`disabledExempt`（provider 级）**：config JSON 顶层声明 `{"disabledExempt":["oas-button"]}`，按 tag 整类豁免

优先级：组件显式 `disabled` > `disabled-skip` 豁免 > `disabledExempt` 整类豁免 > provider 注入 disabled。`disabled-skip` 为全局约定属性（非组件自身 API，不进属性表）。导航/链接类组件（link / menu / breadcrumb 等）暂不接注入消费——它们天然豁免全局禁用，宿主也可按需用 `disabledExempt` 显式声明其他整类豁免。

<DemoBlock title="全局禁用">
  <oas-space>
    <oas-button type="primary" onclick="setCpDisabled(true)">禁用</oas-button>
    <oas-button onclick="setCpDisabled(false)">恢复</oas-button>
  </oas-space>
  <oas-config-provider id="cp-disabled" style="margin-top: 16px; display: block; padding: 16px; border-radius: 8px; background: var(--oas-color-bg)">
    <oas-space wrap>
      <oas-button type="primary">提交</oas-button>
      <oas-input placeholder="请输入内容" style="width: 180px"></oas-input>
      <oas-select placeholder="请选择" style="width: 160px"></oas-select>
      <oas-checkbox>我已阅读协议</oas-checkbox>
      <oas-switch></oas-switch>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

<DemoBlock title="disabled-skip 单个逃逸">
  <oas-space>
    <oas-button type="primary" onclick="setCpSkip(true)">禁用</oas-button>
    <oas-button onclick="setCpSkip(false)">恢复</oas-button>
  </oas-space>
  <oas-config-provider id="cp-skip" style="margin-top: 16px; display: block; padding: 16px; border-radius: 8px; background: var(--oas-color-bg)">
    <oas-space>
      <oas-button disabled-skip>仍可操作（disabled-skip）</oas-button>
      <oas-button>跟随全局禁用</oas-button>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

<DemoBlock title="disabledExempt 整类豁免">
  <oas-space>
    <oas-button type="primary" onclick="setCpExempt(true)">禁用</oas-button>
    <oas-button onclick="setCpExempt(false)">恢复</oas-button>
  </oas-space>
  <oas-config-provider id="cp-exempt" config='{"disabledExempt":["oas-button"]}' style="margin-top: 16px; display: block; padding: 16px; border-radius: 8px; background: var(--oas-color-bg)">
    <oas-space>
      <oas-button type="primary">按钮整类豁免</oas-button>
      <oas-input placeholder="输入框跟随禁用" style="width: 180px"></oas-input>
    </oas-space>
  </oas-config-provider>
</DemoBlock>

## 就近优先

内层 config-provider 覆盖外层：内层包裹的组件用内层配置，外层（未再嵌套）的组件用外层配置。

<DemoBlock title="就近优先">
  <oas-config-provider locale="en">
    <oas-space style="margin-bottom: 8px"><oas-tag>外层 en</oas-tag></oas-space>
    <oas-config-provider locale="zh-CN">
      <oas-space><oas-tag>内层 zh-CN</oas-tag></oas-space>
    </oas-config-provider>
  </oas-config-provider>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { registerLocale } = await import('@oas-ui/i18n')
  const en = (await import('@oas-ui/i18n/en')).default
  registerLocale(en)
  const { message } = await import('@oas-ui/ui')
  window.message = message
  window.setCpLocale = (locale) => document.getElementById('cp-locale')?.setAttribute('locale', locale)
  window.setCpSize = (size) => document.getElementById('cp-size')?.setAttribute('size', size)
  window.setCpTheme = (theme) => document.getElementById('cp-theme')?.setAttribute('theme', theme)
  window.setCpConfig = (variant) => {
    const cp = document.getElementById('cp-config')
    if (variant) cp?.setAttribute('config', JSON.stringify({ 'oas-button': { variant } }))
    else cp?.removeAttribute('config')
  }
  window.setCpDirection = (direction) => document.getElementById('cp-direction')?.setAttribute('direction', direction)
  window.setCpZ = (z) => {
    const cp = document.getElementById('cp-z')
    if (z) cp?.setAttribute('z-index', String(z))
    else cp?.removeAttribute('z-index')
  }
  window.setCpDisabled = (on) => {
    const cp = document.getElementById('cp-disabled')
    if (on) cp?.setAttribute('disabled', '')
    else cp?.removeAttribute('disabled')
  }
  window.setCpSkip = (on) => {
    const cp = document.getElementById('cp-skip')
    if (on) cp?.setAttribute('disabled', '')
    else cp?.removeAttribute('disabled')
  }
  window.setCpExempt = (on) => {
    const cp = document.getElementById('cp-exempt')
    if (on) cp?.setAttribute('disabled', '')
    else cp?.removeAttribute('disabled')
  }
  window.zMsg = () => message.success('浮层起始值生效')
})
</script>

## API

### oas-config-provider

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `config` | 组件级默认配置 JSON（如 `{"oas-button":{"variant":"outlined"}}`）；组件经就近读取 `[tag][key]`，自身显式属性优先；顶层键 `disabledExempt`（tag 数组）整类豁免全局禁用；非法 JSON 忽略 + dev 告警 | `string` | — |
| `direction` | 全局方向注入（`ltr`/`rtl`），设置时写入宿主 `dir` 属性（CSS direction 继承穿透 light/shadow 子树）；组件可经 `injectValue('direction')` 消费；非法值回落 `ltr` + dev 告警 | `string` | — |
| `disabled` | 全局禁用：子树内已接入注入的表单族控件未显式设置 `disabled` 时统一禁用；组件级逃逸用 `disabled-skip` 属性、整类逃逸用 config JSON 顶层 `disabledExempt` | — | — |
| `locale` | 包裹子树的内置文案语言（需已注册），就近优先于全局 `setLocale()` | — | — |
| `size` | 包裹组件的默认尺寸，组件自身未显式设置时生效（`sm`/`md`/`lg` 缩写由子组件归一） | — | — |
| `theme` | 包裹子树的请求主题，实际生效值写入 `data-theme`；`system` 跟随 `prefers-color-scheme`，缺失/空值继承外层，显式主题名优先于系统与存储 | — | — |
| `theme-storage-key` | 可选 localStorage 键，保存/恢复 `{"theme":"light"\|"dark"\|"system"}` 显式偏好；仅 system 首次连接/换键时恢复，无键不读写，坏值与异常安全降级 | — | — |
| `z-index` | 浮层全局起始值（正整数）；写入宿主 `--oas-z-index-base`，子树内浮层 z-index 统一抬升；非法值忽略 + dev 告警 | `string` | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 被提供配置的子树内容 |

- 组件读取顺序：自身属性 > config-provider > 全局默认。
- `locale` 需先 `registerLocale()` 注册语言包，未注册时回退全局 translator。
