import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isAuthorized, unauthorized } from '@/lib/auth'
import { addDays, dayRange, nowInBR } from '@/lib/scheduling/dates'


export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return unauthorized()
  }

  try {
    const today = nowInBR().date
    const monthStart = today.slice(0, 8) + '01'
    const monthEnd = addDays(addDays(monthStart, 32).slice(0, 8) + '01', -1)
    const active = { status: { not: 'CANCELLED' as const } }

    // Total de agendamentos (sem cancelados)
    const totalAppointments = await prisma.appointment.count({ where: active })

    // Agendamentos este mês (dia da consulta no mês corrente, horário de Brasília)
    const appointmentsThisMonth = await prisma.appointment.count({
      where: { ...active, date: dayRange(monthStart, monthEnd) }
    })

    // Agendamentos por status
    const appointmentsByStatus = await prisma.appointment.groupBy({
      by: ['status'],
      _count: true
    })

    // Serviços mais solicitados
    const topServices = await prisma.appointment.groupBy({
      by: ['service'],
      where: active,
      _count: true,
      orderBy: {
        _count: {
          service: 'desc'
        }
      },
      take: 5
    })

    // Horários mais populares
    const popularTimes = await prisma.appointment.groupBy({
      by: ['time'],
      where: active,
      _count: true,
      orderBy: {
        _count: {
          time: 'desc'
        }
      },
      take: 5
    })

    // Agendamentos de hoje até daqui a 7 dias
    const upcomingWhere = {
      date: dayRange(today, addDays(today, 7)),
      status: { in: ['PENDING' as const, 'CONFIRMED' as const] }
    }
    const [upcomingAppointments, upcomingCount] = await Promise.all([
      prisma.appointment.findMany({
        where: upcomingWhere,
        orderBy: [{ date: 'asc' }, { time: 'asc' }],
        take: 20
      }),
      prisma.appointment.count({ where: upcomingWhere })
    ])

    // Total de conversas
    const totalConversations = await prisma.conversation.count()

    // Conversão (últimos 30 dias): pacientes que conversaram com o bot e agendaram por ele
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const [talked, booked] = await Promise.all([
      prisma.conversation.findMany({ where: { createdAt: { gte: since } }, distinct: ['phoneNumber'], select: { phoneNumber: true } }),
      prisma.appointment.findMany({
        where: { createdAt: { gte: since }, conversationId: { not: null } },
        distinct: ['customerPhone'],
        select: { customerPhone: true }
      })
    ])
    const conversionRate = talked.length > 0 ? Math.round((booked.length / talked.length) * 100) : 0

    return NextResponse.json({
      totalAppointments,
      appointmentsThisMonth,
      appointmentsByStatus: appointmentsByStatus.map(item => ({
        status: item.status,
        count: item._count
      })),
      topServices: topServices.map(item => ({
        service: item.service,
        count: item._count
      })),
      popularTimes: popularTimes.map(item => ({
        time: item.time,
        count: item._count
      })),
      upcomingAppointments,
      upcomingCount,
      totalConversations,
      conversionRate,
      conversionWindow: {
        patientsTalked: talked.length,
        patientsBooked: booked.length
      }
    })
  } catch (error) {
    console.error('Erro ao buscar estatísticas:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
