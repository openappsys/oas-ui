import { describe, it, expect } from 'vitest'
import {
  CARD_BRANDS,
  cardDisplayMax,
  cardMaxDigits,
  countDigitsBefore,
  detectCardBrand,
  displayIndexForDigit,
  formatCardNumber,
  isCardSeparator,
  luhnCheck,
  stripCardDigits,
  toCardDigits,
  type CardBrand,
} from './credit-card.js'

describe('credit-card 品牌识别（前缀表契约）', () => {
  it('识别全家族：4=visa / 51-55=mc / 34·37=amex / 62=unionpay / 35=jcb / 30·36·38=diners', () => {
    expect(detectCardBrand('4242424242424242')).toBe('visa')
    expect(detectCardBrand('5105105105105100')).toBe('mastercard')
    expect(detectCardBrand('5500005555555559')).toBe('mastercard')
    expect(detectCardBrand('378282246310005')).toBe('amex')
    expect(detectCardBrand('341111111111111')).toBe('amex')
    expect(detectCardBrand('6212345678901234')).toBe('unionpay')
    expect(detectCardBrand('3530111333300000')).toBe('jcb')
    expect(detectCardBrand('30569309025904')).toBe('diners')
    expect(detectCardBrand('36227206277126')).toBe('diners')
    expect(detectCardBrand('38520000023237')).toBe('diners')
  })

  it('前缀不足或不在表内 → null（不显示品牌标识）', () => {
    expect(detectCardBrand('')).toBeNull()
    expect(detectCardBrand('3')).toBeNull()
    expect(detectCardBrand('50')).toBeNull() // 50 不在 51-55
    expect(detectCardBrand('56')).toBeNull()
    expect(detectCardBrand('9')).toBeNull()
    expect(detectCardBrand('35')).toBe('jcb')
  })

  it('空格 / 连字符 / 全角数字不影响识别', () => {
    expect(detectCardBrand('4242 4242')).toBe('visa')
    expect(detectCardBrand('3782-822463-10005')).toBe('amex')
    expect(detectCardBrand('６２１２ ３４５６')).toBe('unionpay')
  })

  it('CARD_BRANDS 覆盖全部品牌且无重复', () => {
    expect([...CARD_BRANDS].sort()).toEqual(['amex', 'diners', 'jcb', 'mastercard', 'unionpay', 'visa'].sort())
    expect(new Set(CARD_BRANDS).size).toBe(CARD_BRANDS.length)
  })
})

describe('credit-card 清洗（strip / toCardDigits）', () => {
  it('剔除空格与连字符，只留数字', () => {
    expect(stripCardDigits('4242 4242-4242 4242')).toBe('4242424242424242')
    expect(stripCardDigits('  3782 822463 10005 ')).toBe('378282246310005')
  })

  it('全角数字归一为半角', () => {
    expect(stripCardDigits('４２４２ ４２４２')).toBe('42424242')
    expect(stripCardDigits('４２４２')).toBe('4242')
  })

  it('字母与其它符号被整体丢弃', () => {
    expect(stripCardDigits('42a42#4242.42')).toBe('4242424242')
    expect(stripCardDigits('abc')).toBe('')
  })

  it('toCardDigits 按品牌上限裁剪（visa 16 / amex 15 / unionpay 19 / diners 14）', () => {
    expect(toCardDigits('4'.repeat(25))).toHaveLength(16)
    expect(toCardDigits('37' + '7'.repeat(30))).toHaveLength(15)
    expect(toCardDigits('62' + '4'.repeat(30))).toHaveLength(19)
    expect(toCardDigits('30' + '5'.repeat(30))).toHaveLength(14)
    expect(toCardDigits('9'.repeat(30))).toHaveLength(16)
  })
})

describe('credit-card 分组格式化', () => {
  it('通用 16 位按 4-4-4-4 分组', () => {
    expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242')
    expect(formatCardNumber('5105105105105100')).toBe('5105 1051 0510 5100')
  })

  it('Amex 15 位按 4-6-5 分组（品牌切换即换模板）', () => {
    expect(formatCardNumber('378282246310005')).toBe('3782 822463 10005')
  })

  it('19 位卡按 4-4-4-4-3 分组（末组不足 4 位）', () => {
    expect(formatCardNumber('6212345678901234567')).toBe('6212 3456 7890 1234 567')
  })

  it('渐进显示：不产生首尾空格，未满一组也照常显示', () => {
    expect(formatCardNumber('')).toBe('')
    expect(formatCardNumber('4')).toBe('4')
    expect(formatCardNumber('424')).toBe('424')
    expect(formatCardNumber('4242')).toBe('4242')
    expect(formatCardNumber('42424')).toBe('4242 4')
  })

  it('幂等：对已格式化的显示值再次格式化结果不变', () => {
    const display = '3782 822463 10005'
    expect(formatCardNumber(display)).toBe(display)
    expect(formatCardNumber(formatCardNumber('6212345678901234567'))).toBe('6212 3456 7890 1234 567')
  })

  it('分组后超限位数按品牌裁剪（粘贴超长不溢出）', () => {
    expect(formatCardNumber('4242 4242 4242 4242 4242')).toBe('4242 4242 4242 4242')
    expect(formatCardNumber('3782 8224 6310 0059 9')).toBe('3782 822463 10005')
  })
})

describe('credit-card maxlength 联动（含分组空格）', () => {
  it('通用 16 位 → 19 字符（16 位 + 3 空格）', () => {
    expect(cardDisplayMax(null)).toBe(19)
    expect(cardDisplayMax('visa')).toBe(19)
    expect(cardDisplayMax('mastercard')).toBe(19)
  })

  it('Amex 15 位 → 17 字符（4-6-5 两处分隔）', () => {
    expect(cardDisplayMax('amex')).toBe(17)
  })

  it('19 位卡 → 23 字符；Diners 14 位 → 17 字符', () => {
    expect(cardDisplayMax('unionpay')).toBe(23)
    expect(cardDisplayMax('jcb')).toBe(23)
    expect(cardDisplayMax('diners')).toBe(17)
  })

  it('cardMaxDigits 与显示长度自洽（满额格式化结果长度 = 该品牌显示上限）', () => {
    const samples: Record<CardBrand, string> = {
      visa: '4',
      mastercard: '51',
      amex: '37',
      unionpay: '62',
      jcb: '35',
      diners: '30',
    }
    for (const brand of CARD_BRANDS) {
      const prefix = samples[brand]!
      const full = formatCardNumber(prefix + '0'.repeat(cardMaxDigits(brand) - prefix.length))
      expect(full.replace(/ /g, ''), brand).toHaveLength(cardMaxDigits(brand))
      expect(full.length, brand).toBe(cardDisplayMax(brand))
    }
  })
})

describe('credit-card Luhn 校验', () => {
  it('有效卡号通过（含带格式与全角输入）', () => {
    expect(luhnCheck('4242424242424242')).toBe(true)
    expect(luhnCheck('4242 4242 4242 4242')).toBe(true)
    expect(luhnCheck('378282246310005')).toBe(true)
    expect(luhnCheck('6011111111111117')).toBe(true)
    expect(luhnCheck('４２４２４２４２４２４２４２４２')).toBe(true)
  })

  it('校验位错误 / 位数改动判否', () => {
    expect(luhnCheck('4242424242424241')).toBe(false)
    expect(luhnCheck('378282246310006')).toBe(false)
    expect(luhnCheck('4111111111111112')).toBe(false)
    expect(luhnCheck('4111111111111111')).toBe(true)
  })

  it('边界：空串与纯非数字 → false；单数字 0 与全 0 串在数学上通过', () => {
    expect(luhnCheck('')).toBe(false)
    expect(luhnCheck('   ')).toBe(false)
    expect(luhnCheck('abcd')).toBe(false)
    // Luhn 只校验校验位，不判断长度/品牌：全 0 的加权和为 0，数学上通过
    expect(luhnCheck('0')).toBe(true)
    expect(luhnCheck('0000000000000000')).toBe(true)
    expect(luhnCheck('00')).toBe(true)
  })
})

describe('credit-card 光标辅助', () => {
  it('displayIndexForDigit 返回第 n 个数字之后的位置（不越过分隔符）', () => {
    const display = '4242 4242 4242 4242'
    expect(displayIndexForDigit(display, 0)).toBe(0)
    expect(displayIndexForDigit(display, 4)).toBe(4)
    expect(displayIndexForDigit(display, 5)).toBe(6)
    expect(displayIndexForDigit(display, 16)).toBe(19)
    expect(displayIndexForDigit(display, 99)).toBe(19)
  })

  it('countDigitsBefore 统计前缀中的数字个数', () => {
    const display = '3782 822463 10005'
    expect(countDigitsBefore(display, 0)).toBe(0)
    expect(countDigitsBefore(display, 4)).toBe(4)
    expect(countDigitsBefore(display, 5)).toBe(4)
    expect(countDigitsBefore(display, 6)).toBe(5)
    expect(countDigitsBefore(display, 999)).toBe(15)
  })

  it('isCardSeparator 只把「有内容且非数字」判为分隔符', () => {
    expect(isCardSeparator(' ')).toBe(true)
    expect(isCardSeparator('-')).toBe(true)
    expect(isCardSeparator('4')).toBe(false)
    expect(isCardSeparator('')).toBe(false)
    expect(isCardSeparator(undefined)).toBe(false)
  })
})
