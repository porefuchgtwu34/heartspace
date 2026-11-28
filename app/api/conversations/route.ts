import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/session'

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(req.url)
    const withUserId = searchParams.get('with')

    if (withUserId) {
      if (withUserId === user.id) {
        return NextResponse.json({ error: 'Cannot message yourself' }, { status: 400 })
      }

      const other = await db.user.findUnique({ where: { id: withUserId } })
      if (!other) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 })
      }

      // Find existing conversation between the two users (either direction)
      let conversation = await db.conversation.findFirst({}
        where: {
          OR: [
            { participantAId: user.id, participantBId: withUserId },
            { participantAId: withUserId, participantBId: user.id },
          ],
        },
        include: {
          participantA: { select: { id: true, username: true, avatarUrl: true, bio: true } },
          participantB: { select: { id: true, username: true, avatarUrl: true, bio: true } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
          _count: {
            select: {
              messages: {
                where: { senderId: { not: user.id }, read: false },
              },
            },
          },
        },
      })

      // Create on demand if none exists
      if (!conversation) {
        conversation = await db.conversation.create({}
          data: { participantAId: user.id, participantBId: withUserId },
          include: {
            participantA: { select: { id: true, username: true, avatarUrl: true, bio: true } },
            participantB: { select: { id: true, username: true, avatarUrl: true, bio: true } },
            messages: true,
            _count: {
              select: {
                messages: {
                  where: { senderId: { not: user.id }, read: false },
                },
              },
            },
          },
        })
      }

      const otherUser = conversation.participantAId === user.id
        ? conversation.participantB
        : conversation.participantA

      return NextResponse.json([
        {
          id: conversation.id,
          other: otherUser,
          lastMessage: conversation.messages[0]
            ? {
                id: conversation.messages[0].id,
                content: conversation.messages[0].content,
                senderId: conversation.messages[0].senderId,
                createdAt: conversation.messages[0].createdAt,
                read: conversation.messages[0].read,
              }
            : null,
          updatedAt: conversation.updatedAt,
          unread: conversation._count.messages,
        },
      ])
    }

    // List all conversations for the current user
    const conversations = await db.conversation.findMany({}
      where: {
        OR: [{ participantAId: user.id }, { participantBId: user.id }],
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        participantA: { select: { id: true, username: true, avatarUrl: true, bio: true } },
        participantB: { select: { id: true, username: true, avatarUrl: true, bio: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        _count: {
          select: {
            messages: {
              where: { senderId: { not: user.id }, read: false },
            },
          },
        },
      },
    })

    const result = conversations.map((c) => {
      const otherUser = c.participantAId === user.id ? c.participantB : c.participantA
      return {
        id: c.id,
        other: otherUser,
        lastMessage: c.messages[0]
          ? {
              id: c.messages[0].id,
              content: c.messages[0].content,
              senderId: c.messages[0].senderId,
              createdAt: c.messages[0].createdAt,
              read: c.messages[0].read,
            }
          : null,
        updatedAt: c.updatedAt,
        unread: c._count.messages,
      }
    })

    return NextResponse.json(result)
  } catch (e: any) {
    if (e.message === ' UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('GET /api/conversations error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
