import { describe, it, expect } from 'vitest'
// registry（全量数据）已移出 barrel：需要全量数据的代码显式走 registry 子路径
import { iconRegistry, iconNames } from './registry.js'
import {
  checkPath,
  closePath,
  arrowUpPath,
  arrowDownPath,
  arrowLeftPath,
  arrowRightPath,
  languagePath,
  translatePath,
  sunPath,
  moonPath,
  monitorPath,
} from './index.js'

describe('@oas-ui/icons', () => {
  it('registry 与 iconNames 一致', () => {
    expect(Object.keys(iconRegistry)).toEqual([...iconNames])
    expect(iconNames.length).toBeGreaterThanOrEqual(20)
  })

  it('每个图标内容为可用的 SVG 片段（含 path 或 circle/rect）', () => {
    for (const name of iconNames) {
      const content = iconRegistry[name]
      expect(content).toMatch(/<(path|circle|rect|line)/)
      expect(content).toContain('currentColor')
    }
  })

  it('按名独立模块可静态导入（tree-shakable 路径）', () => {
    expect(checkPath).toContain('M3.5 8.5')
    expect(closePath).toContain('M4 4 L12 12')
  })

  it('name 属性语义与 registry key 对应（kebab-case）', () => {
    expect(iconRegistry['chevron-down']).toBeTruthy()
    expect(iconRegistry['arrow-right']).toBeTruthy()
  })
})

describe('方向类图标几何语义（SVG y 轴向下）', () => {
  // 常量为完整 <path d="..."/> 片段：先取 d 属性，末段为箭头折线，三点依次为 左翼/顶点/右翼
  const parseArrowHead = (pathEl: string) => {
    const d = /d="([^"]+)"/.exec(pathEl)?.[1] ?? ''
    const subpaths = d.split('M').filter(Boolean)
    const head = (subpaths[subpaths.length - 1] ?? '').trim()
    const nums = (head.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    if (nums.length !== 6) throw new Error(`无法解析箭头折线: ${d}`)
    const [x0, y0, x1, y1, x2, y2] = nums as [number, number, number, number, number, number]
    return [
      { x: x0, y: y0 },
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ] as const
  }

  it('arrow-up 箭头尖朝上（顶点 y 小于两翼）', () => {
    const [l, apex, r] = parseArrowHead(arrowUpPath)
    expect(apex.y).toBeLessThan(l.y)
    expect(apex.y).toBeLessThan(r.y)
  })

  it('arrow-down 箭头尖朝下（顶点 y 大于两翼）', () => {
    const [l, apex, r] = parseArrowHead(arrowDownPath)
    expect(apex.y).toBeGreaterThan(l.y)
    expect(apex.y).toBeGreaterThan(r.y)
  })

  it('arrow-left 箭头尖朝左（顶点 x 小于两翼）', () => {
    const [t, apex, b] = parseArrowHead(arrowLeftPath)
    expect(apex.x).toBeLessThan(t.x)
    expect(apex.x).toBeLessThan(b.x)
  })

  it('arrow-right 箭头尖朝右（顶点 x 大于两翼）', () => {
    const [t, apex, b] = parseArrowHead(arrowRightPath)
    expect(apex.x).toBeGreaterThan(t.x)
    expect(apex.x).toBeGreaterThan(b.x)
  })

  it('language（globe）：圆 + 纬线 + 经线纺锤（国际化/地区切换）', () => {
    expect(languagePath).toMatch(/circle[^>]*r="6\.5"/)
    expect(languagePath).toContain('M1.5 8 H14.5')
    expect(iconRegistry['language']).toBe(languagePath)
  })

  it('translate（文A）：「文」大 A 小（点+横+撇捺交叉成乂、中间留空）+ 拉丁 A（翻译动作）', () => {
    expect(translatePath).toContain('M5.9 4.9 L1.7 10.3')
    expect(translatePath).toMatch(/L11\.8 8\.5 L13\.8 14\.5/)
    expect(iconRegistry['translate']).toBe(translatePath)
  })
})

describe('主题切换三件套（sun/moon/monitor，对应 config-provider theme 三态）', () => {
  const THEME_TRIO = ['sun', 'moon', 'monitor'] as const

  it('registry 登记三枚 kebab 名且全表无重名（54 + 3 = 57）', () => {
    for (const name of THEME_TRIO) {
      expect(iconRegistry[name], `${name} 应在 registry`).toEqual(expect.any(String))
      expect(iconNames.filter((n) => n === name).length, `${name} 应恰好出现一次`).toBe(1)
    }
    expect(new Set(iconNames).size).toBe(iconNames.length)
    expect(iconNames.length).toBe(57)
  })

  it('三枚 path 为合法 SVG 片段（图形元素 + currentColor；sun/monitor 1.5 单描边 fill none，moon 实心 fill）', () => {
    for (const name of THEME_TRIO) {
      const content = iconRegistry[name]
      expect(content).toMatch(/<(path|circle|rect)/)
      expect(content).toContain('currentColor')
      if (name !== 'moon') {
        expect(content).toContain('stroke-width="1.5"')
        expect(content).toContain('fill="none"')
      }
      for (const m of content.matchAll(/d="([^"]+)"/g)) {
        expect(m[1]!.length, `${name} 的 d 不应为空`).toBeGreaterThan(5)
        expect(m[1]).toMatch(/[MLAZHVCSQ]/)
      }
    }
  })

  it('sun（浅色态）= 居中圆 + 8 短射线（45° 均布，几何对称）', () => {
    expect(sunPath).toMatch(/<circle[^>]*cx="8" cy="8" r="3\.2"/)
    const d = /d="([^"]+)"/.exec(sunPath)![1]!
    const rays = d.split('M').filter(Boolean)
    expect(rays.length, '应为 8 条射线').toBe(8)
    // 角度/半径等距锁定（防只数段数不看几何）：每条射线端点须落在 45° 均布方向上（±0.75°）
    const coords = rays.map((seg) => {
      const m = seg.match(/([\d.]+) ([\d.]+) L ?([\d.]+) ([\d.]+)/)!
      return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] as [number, number, number, number]
    })
    for (const [x0, y0, x1, y1] of coords) {
      const midAngle = ((Math.atan2((y0 + y1) / 2 - 8, (x0 + x1) / 2 - 8) * 180) / Math.PI + 360) % 360
      const nearest45 = Math.round(midAngle / 45) * 45
      expect(Math.abs(midAngle - nearest45), `射线角度 ${midAngle} 应贴近 ${nearest45}°`).toBeLessThan(0.75)
      const r0 = Math.hypot(x0 - 8, y0 - 8)
      const r1 = Math.hypot(x1 - 8, y1 - 8)
      expect(r0, '射线内径 ≈ 4.9').toBeGreaterThan(4.7)
      expect(r0).toBeLessThan(5.1)
      expect(r1, '射线外径 ≈ 6.6').toBeGreaterThan(6.4)
      expect(r1).toBeLessThan(6.8)
    }
    expect(iconRegistry['sun']).toBe(sunPath)
  })

  it('moon（暗色态）= 双弧单 path 实心月牙（40° 斜置，角朝右上，fill 渲染）', () => {
    const d = /d="([^"]+)"/.exec(moonPath)![1]!
    expect(d.match(/A/g)!.length, '应恰为外弧 + 内弧两段弧').toBe(2)
    // 外弧 A6.4 6.4 0 1 0 与内弧 A5.6 5.6 0 0 1 半径/flags 不变（旋转保向）：
    // 绕 (8,8) 斜置 40° 后角端点 (11.6,2.4)/(11.6,13.6) → (14.36,6.02)/(7.16,14.60)，角连线相对竖直向右上倾 40°
    expect(d).toBe('M14.36 6.02 A6.4 6.4 0 1 0 7.16 14.60 A5.6 5.6 0 0 1 14.36 6.02 Z')
    expect(d.trim().endsWith('Z')).toBe(true)
    expect(moonPath).toContain('fill="currentColor"')
    expect(iconRegistry['moon']).toBe(moonPath)
  })

  it('monitor（跟随系统态）= 圆角矩形屏（4 圆角弧）+ 底座支架', () => {
    const d = /d="([^"]+)"/.exec(monitorPath)![1]!
    expect(d.match(/A/g)!.length, '屏体应恰为 4 个圆角弧').toBe(4)
    expect(monitorPath).toContain('M8 10.5 V12.8')
    expect(monitorPath).toContain('M5.5 13.8 H10.5')
    expect(iconRegistry['monitor']).toBe(monitorPath)
  })
})
