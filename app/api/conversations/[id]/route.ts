import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isAuthorized, unauthorized } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!isAuthorized(request)) return unauthorized()

  try {
    const conversation = await prisma.conversation.findUnique({
      where: {
        id: params.id
      },
      include: {
        messages: {
          orderBy: {
            timestamp: 'asc'
          }
        }
      }
    })

    if (!conversation) {
      return NextResponse.json(
        { success: false, error: 'Conversa não encontrada' },
        { status: 404 }
      )
    }

    const context = conversation.context as any

    const formattedConversation = {
      id: conversation.id,
      phoneNumber: conversation.phoneNumber,
      customerName: context?.customerName || context?.name || null,
      service: context?.service || null,
      date: context?.date || null,
      time: context?.time || null,
      messages: conversation.messages.map(msg => ({
        id: msg.id,
        role: msg.role.toLowerCase(),
        content: msg.content,
        createdAt: msg.timestamp
      })),
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt
    }

    return NextResponse.json({
      success: true,
      conversation: formattedConversation
    })
  } catch (error) {
    console.error('Erro ao buscar conversa:', error)
    return NextResponse.json(
      { success: false, error: 'Erro ao buscar conversa' },
      { status: 500 }
    )
  }
}
