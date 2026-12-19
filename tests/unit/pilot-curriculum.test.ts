import { describe, expect, test } from 'vitest'
import { BLOCK_HOURS, COURSE_MODULES } from '@/lib/books/modules'
import { prisma } from '../setup'

describe('Pilot curriculum scope', () => {
  test('retains ten modules and 450 planned hours with matching lesson allocations', () => {
    expect(COURSE_MODULES).toHaveLength(10)
    expect(COURSE_MODULES.reduce((total, module) => total + module.lessons.length, 0)).toBe(140)

    for (const courseModule of COURSE_MODULES) {
      expect(courseModule.hours).toBe(45)
      expect(courseModule.lessons).toHaveLength(14)
      expect(courseModule.lessons.filter(lesson => lesson.block === 'final')).toHaveLength(1)

      const lessonHours = Object.fromEntries(
        Object.keys(BLOCK_HOURS).map(block => [block, 0]),
      ) as Record<string, number>
      for (const lesson of courseModule.lessons) {
        lessonHours[lesson.block] += lesson.hours
      }

      expect(lessonHours).toEqual(BLOCK_HOURS)
    }

    expect(COURSE_MODULES.reduce((total, courseModule) => total + courseModule.hours, 0)).toBe(450)
  })

  test('seed persists fourteen curriculum topics for each Pilot module', async () => {
    const topics = await prisma.curriculumTopic.findMany({
      where: { module: { in: COURSE_MODULES.map(courseModule => courseModule.code) } },
      select: { module: true, cefrLevel: true, skill: true, order: true },
    })

    expect(topics).toHaveLength(140)
    for (const courseModule of COURSE_MODULES) {
      const moduleTopics = topics.filter(topic => topic.module === courseModule.code)
      expect(moduleTopics).toHaveLength(14)
      expect(moduleTopics.filter(topic => topic.order === 99)).toHaveLength(1)
      expect(new Set(moduleTopics.map(topic => topic.cefrLevel))).toEqual(new Set([courseModule.levelGroup]))
      expect(new Set(moduleTopics.map(topic => topic.skill))).toEqual(
        new Set(['reading', 'writing', 'listening', 'speaking']),
      )
    }
  })
})
