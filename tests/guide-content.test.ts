import { describe, expect, it } from 'vitest'
import { answerFromGuide, isGuideQuestion } from '../src/app/guide-content'

describe('ENA developer profile routing', () => {
  it('does not route a customer birth-date question to the developer profile', () => {
    const question = 'Ngày sinh của khách hàng Nguyễn Văn A là gì?'
    expect(isGuideQuestion(question)).toBe(false)
    expect(answerFromGuide(question)).not.toContain('Người phát triển ứng dụng TÓC QUYỀN')
  })

  it('keeps explicit Q-89 profile questions on the guide route', () => {
    const question = 'Q-89 sinh vào lúc nào?'
    expect(isGuideQuestion(question)).toBe(true)
    expect(answerFromGuide(question)).toContain('Người phát triển ứng dụng TÓC QUYỀN')
  })
})
