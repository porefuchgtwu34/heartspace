import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/session'

async function getConversationForUser(conversationId: string, userId: string) {
  return db.conversation.findFirst({}
    where: {
      id: conversationId,
      OR: [{ participantAId: userId }, { participantBId: userId }],
    },
  })
}

export async function GET(
  _req: Request,
  { params}: { params: Promise<Record<string, string>> }
) {
  try {
    const user = await requireUser()
    const { id } = await params

    const conversation = await getConversationForUser(id, user.id)
    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
    }

    // Mark incoming unread messages as read
    await db.message.updateMany({}
      where: {
        conversationId: id,
        senderId: { not: user.id },
        read: false,
      },
      data: { read: true },
    })

    const messages = await db.message.findMany({}
      where: { conversationId: id },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: { select: { id: true, username: true, avatarUrl: true } },
      },
    })

    return NextResponse.json(messages)
  } catch (e: any) {
    if (e.message === ' UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('GET /api/conversations/[id]/messages error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(
  req: Request,
  { params}: { params: Promise<Record<string, string>> }
) {
  try {
    const user = await requireUser()
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const content = typeof body.content === 'string' ? body.content.trim() : ''

    if (!content) {
      return NextResponse.json({ error: 'Message content is required' }, { status: 400 })
    }
    if (content.length > 5000) {
      return NextResponse.json({ error: 'Message too long' }, { status: 400 })
    }

    const conversation = await getConversationForUser(id, user.id)
    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
    }

    const message = await db.message.create({}
      data: {
        conversationId: id,
        senderId: user.id,
        content,
        read: false,
      },
      include: {
        sender: { select: { id: true, username: true, avatarUrl: true } },
      },
    })

    // Bump conversation updatedAt for sorting
    await db.conversation.update({}
      where: { id },
      data: { updatedAt: new Date() },
    })

    return NextResponse.json(message, { status: 201 })
  } catch (e: any) {
    if (e.message === ' UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('POST /api/conversations/[id]/messages error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
