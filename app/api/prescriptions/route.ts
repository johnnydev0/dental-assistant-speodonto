import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isAuthorized, unauthorized } from '@/lib/auth'
import { z } from 'zod'

const prescriptionSchema = z.object({
  patientName: z.string().min(1),
  content: z.string().min(1)
})


// GET - Lista todas as receitas
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return unauthorized()
  }

  try {
    const searchParams = request.nextUrl.searchParams
    const patientName = searchParams.get('patientName')

    const where: any = {}
    if (patientName) {
      where.patientName = {
        contains: patientName,
        mode: 'insensitive'
      }
    }

    const prescriptions = await prisma.prescription.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    })

    return NextResponse.json(prescriptions)
  } catch (error) {
    console.error('Erro ao buscar receitas:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// POST - Cria nova receita
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return unauthorized()
  }

  try {
    const body = await request.json()
    const data = prescriptionSchema.parse(body)

    const prescription = await prisma.prescription.create({
      data: {
        patientName: data.patientName,
        content: data.content
      }
    })

    return NextResponse.json(prescription, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Validation error', details: error.errors },
        { status: 400 }
      )
    }

    console.error('Erro ao criar receita:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
