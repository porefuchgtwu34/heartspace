/**
 * HeartSpace Socket.IO server — real-time messaging, typing indicators, presence.
 *
 * Runs standalone. On Railway, PORT is assigned automatically; locally
 * falls back to SOCKET_PORT or 3003. No Caddy needed — the client
 * connects directly to this service's public URL.
 *
 * This server does NOT persist messages — the REST API in
 * app/api/conversations/[id]/messages handles that. It only fans out
 * events between connected clients in real time.
 *
 * Events (client -> server):
 *   identify          { userId, username }        — register this socket
 *   join-conversation <conversationId>           — enter a room
 *   leave-conversation <conversationId>          — leave a room
 *   typing            { conversationId, userId, username, isTyping }
 *   send-message      { id, conversationId, senderId, senderUsername, content, createdAt }
 *   request-presence  <userId[]>                  — batch online check
 *
 * Events (server -> client):
 *   receive-message   IncomingSocketMessage
 *   typing            { conversationId, userId, username, isTyping }
 *   presence          { userId, username, online }
 *   presence-batch    Record<userId, boolean>
 */

import { Server } from 'socket.io'

const PORT = Number(process.env.PORT || process.env.SOCKET_PORT || 3003)

const io = new Server(PORT, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 20000,
})

/** userId -> { username, socketId } */
const onlineUsers = new Map<string, { username: string; socketId: string }>()

/** socketId -> userId (reverse index for fast cleanup) */
const socketToUser = new Map<string, string>()

io.on('connection', (socket) => {
  let identifiedUserId: string | null = null

  socket.on('identify', (payload: { userId?: string; username?: string }) => {
    if (!payload?.userId) return
    identifiedUserId = payload.userId
    onlineUsers.set(payload.userId, {
      username: payload.username || 'unknown',
      socketId: socket.id,
    })
    socketToUser.set(socket.id, payload.userId)

    // Tell everyone this user is now online
    socket.broadcast.emit('presence', {
      userId: payload.userId,
      username: payload.username || 'unknown',
      online: true,
    })
  })

  socket.on('join-conversation', (conversationId: string) => {
    if (typeof conversationId === 'string' && conversationId) {
      socket.join(`conv:${conversationId}`)
    }
  })

  socket.on('leave-conversation', (conversationId: string) => {
    if (typeof conversationId === 'string' && conversationId) {
      socket.leave(`conv:${conversationId}`)
    }
  })

  socket.on(
    'typing',
    (payload: {
      conversationId?: string
      userId?: string
      username?: string
      isTyping?: boolean
    }) => {
      if (!payload?.conversationId) return
      socket.to(`conv:${payload.conversationId}`).emit('typing', {
        conversationId: payload.conversationId,
        userId: payload.userId,
        username: payload.username,
        isTyping: !!payload.isTyping,
      })
    }
  )

  socket.on(
    'send-message',
    (msg: {
      id?: string
      conversationId?: string
      senderId?: string
      senderUsername?: string
      content?: string
      createdAt?: string
    }) => {
      if (!msg?.conversationId || !msg.id) return
      // Fan out to everyone in the conversation room except the sender
      socket.to(`conv:${msg.conversationId}`).emit('receive-message', {
        id: msg.id,
        conversationId: msg.conversationId,
        senderId: msg.senderId,
        senderUsername: msg.senderUsername,
        content: msg.content,
        createdAt: msg.createdAt,
      })
    }
  )

  socket.on('request-presence', (userIds: string[]) => {
    if (!Array.isArray(userIds)) return
    const batch: Record<string, boolean> = {}
    for (const id of userIds) {
      batch[id] = onlineUsers.has(id)
    }
    socket.emit('presence-batch', batch)
  })

  socket.on('disconnect', () => {
    const userId = socketToUser.get(socket.id)
    if (userId) {
      const username = onlineUsers.get(userId)?.username ?? ''
      onlineUsers.delete(userId)
      socketToUser.delete(socket.id)
      socket.broadcast.emit('presence', {
        userId,
        username,
        online: false,
      })
    }
  })
})

console.log(`HeartSpace socket server listening on port ${PORT}`)
