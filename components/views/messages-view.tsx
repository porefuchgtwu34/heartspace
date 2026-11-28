'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { io, type Socket } from 'socket.io-client'
import { useApp } from '@/lib/store'
import { useCurrentUser } from '@/hooks/use-current-user'
import { api, timeAgo } from '@/lib/api'
import { UserAvatar } from '@/components/user-avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  ArrowLeft,
  Send,
  Search,
  PenSquare,
  Heart,
  MessageCircleHeart,
  Users,
  X,
  Loader2,
} from 'lucide-react'

// ---- Types ----
interface OtherUser {
  id: string
  username: string
  avatarUrl?: string | null
  bio?: string | null
}

interface LastMessage {
  id: string
  content: string
  senderId: string
  createdAt: string
  read: boolean
}

interface Conversation {
  id: string
  other: OtherUser
  lastMessage: LastMessage | null
  updatedAt: string
  unread: number
}

interface ChatMessage {
  id: string
  conversationId: string
  senderId: string
  sender: { id: string; username: string; avatarUrl?: string | null }
  content: string
  read: boolean
  createdAt: string
}

interface SearchUser {
  id: string
  username: string
  avatarUrl?: string | null
  bio?: string | null
}

interface IncomingSocketMessage {
  id: string
  conversationId: string
  senderId: string
  senderUsername: string
  content: string
  createdAt: string
}

// ---- Helpers ----
function formatTime(date: string | Date) {
  const d = typeof date === 'string' ? new Date(date) : date
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function formatDateSeparator(date: string | Date) {
  const d = typeof date === 'string' ? new Date(date) : date
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  if (sameDay(d, today)) return 'Today'
  if (sameDay(d, yesterday)) return 'Yesterday'
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

// ---- Main Component ----
export function MessagesView() {
  const { params, navigate } = useApp()
  const { user, isLoading: userLoading } = useCurrentUser()

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [convLoading, setConvLoading] = useState(true)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [typingMap, setTypingMap] = useState<Record<string, boolean>>({})
  const [presence, setPresence] = useState<Record<string, boolean>>({})
  const [showChatMobile, setShowChatMobile] = useState(false)
  const [newMsgOpen, setNewMsgOpen] = useState(false)
  const [sending, setSending] = useState(false)

  const socketRef = useRef<Socket | null>(null)
  const messagesScrollRef = useRef<HTMLDivElement>(null)
  const activeIdRef = useRef<string | null>(null)
  const conversationsRef = useRef<Conversation[]>([])
  const lastTypingSentRef = useRef<number>(0)
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingClearTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const processedAutoOpenRef = useRef<string>('')
  const didInitialLoadRef = useRef(false)

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])
  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  )

  // ---- Load conversations (optionally silent) ----
  const loadConversations = useCallback(
    async (withUserId?: string, silent = false) => {
      if (!silent) setConvLoading(true)
      try {
        const url = withUserId
          ? `/api/conversations?with=${encodeURIComponent(withUserId)}`
          : '/api/conversations'
        const data = await api<Conversation[]>(url)
        setConversations(data)
        return data
      } catch (e: any) {
        if (!silent) toast.error(e?.message || 'Failed to load conversations')
        return []
      } finally {
        if (!silent) setConvLoading(false)
      }
    },
    []
  )

  // ---- Initial load + handle params.with / params.conv (and future param changes) ----
  useEffect(() => {
    if (!user) return
    const w = params.with
    const c = params.conv
    const key = w ? `with:${w}` : c ? `conv:${c}` : ''

    if (key) {
      if (processedAutoOpenRef.current === key) return
      processedAutoOpenRef.current = key
      if (w) {
        loadConversations(w).then((list) => {
          const target = list.find((x) => x.other.id === w)
          if (target) {
            setActiveId(target.id)
            setShowChatMobile(true)
          }
        })
      } else if (c) {
        if (!conversationsRef.current.find((x) => x.id === c)) {
          loadConversations()
        }
        setActiveId(c)
        setShowChatMobile(true)
      }
    } else if (!didInitialLoadRef.current) {
      didInitialLoadRef.current = true
      loadConversations()
    }
  }, [user, params.with, params.conv, loadConversations])

  // ---- Socket setup ----
  useEffect(() => {
    if (!user) return
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || '/'
    const socket = io(socketUrl, { transports: ['websocket', 'polling'] })
    socketRef.current = socket

    const onConnect = () => {
      socket emit('identify', { userId: user.id, username: user.username })
      const ids = conversationsRef.current.map((c) => c.other.id)
      if (ids.length) socket emit('request-presence', ids)
    }

    const onReceiveMessage = (msg: IncomingSocketMessage) => {
      const currentActive = activeIdRef.current
      const isMine = msg.senderId === user.id

      if (msg.conversationId === currentActive && !isMine) {
        setMessages((prev) => {
          if (prev.find((m) => m.id === msg.id)) return prev
          return [
            ...prev,
            {
              id: msg.id,
              conversationId: msg.conversationId,
              senderId: msg.senderId,
              sender: { id: msg.senderId, username: msg.senderUsername, avatarUrl: null },
              content: msg.content,
              read: true,
              createdAt: msg.createdAt,
            },
          ]
        })
      }

      setConversations((prev) => {
        let found = false
        const next = prev.map((c) => {
          if (c.id !== msg.conversationId) return c
          found = true
          const isOpen = msg.conversationId === currentActive
          return {
            ...c,
            lastMessage: {
              id: msg.id,
              content: msg.content,
              senderId: msg.senderId,
              createdAt: msg.createdAt,
              read: isOpen || isMine,
            },
            updatedAt: msg.createdAt,
            unread: isOpen || isMine ? 0 : c.unread + 1,
          }
        })
        if (!found && !isMine) {
          loadConversations(undefined, true)
        }
        return next
      })
    }

    const onTyping = (payload: {
      conversationId: string
      userId: string
      username: string
      isTyping: boolean
    }) => {
      if (payload.userId === user.id) return
      setTypingMap((prev) => ({ ...prev, [payload.conversationId]: payload.isTyping }))
      if (typingClearTimersRef.current[payload.conversationId]) {
        clearTimeout(typingClearTimersRef.current[payload.conversationId])
      }
      if (payload.isTyping) {
        typingClearTimersRef.current[payload.conversationId] = setTimeout(() => {
          setTypingMap((prev) => ({ ...prev, [payload.conversationId]: false }))
        }, 5000)
      }
    }

    const onPresence = (payload: { userId: string; username: string; online: boolean }) => {
      setPresence((prev) => ({ ...prev, [payload.userId]: payload.online }))
    }

    const onPresenceBatch = (batch: Record<string, boolean>) => {
      setPresence((prev) => ({ ...prev, ...batch }))
    }

    socket.on('connect', onConnect)
    socket.on('receive-message', onReceiveMessage)
    socket.on('typing', onTyping)
    socket.on('presence', onPresence)
    socket.on('presence-batch', onPresenceBatch)

    return () => {
      socket.off('connect', onConnect)
      socket.off('receive-message', onReceiveMessage)
      socket.off('typing', onTyping)
      socket.off('presence', onPresence)
      socket.off('presence-batch', onPresenceBatch)
      socket.disconnect()
      socketRef.current = null
      const clearTimers = typingClearTimersRef.current
      Object.values(clearTimers).forEach(clearTimeout)
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current)
    }
  }, [user, loadConversations])

  // Re-request presence when conversations list changes
  useEffect(() => {
    const socket = socketRef.current
    if (!socket?.connected || !conversations.length) return
    socket emit('request-presence', conversations.map((c) => c.other.id))
  }, [conversations])

  // ---- Join/leave conversation room ----
  useEffect(() => {
    const socket = socketRef.current
    if (!socket || !activeId) return
    socket emit('join-conversation', activeId)
    return () => {
      socket emit('leave-conversation', activeId)
    }
  }, [activeId])

  // ---- Load messages when activeId changes ----
  useEffect(() => {
    if (!activeId) {
      setMessages([])
      return
    }
    let cancelled = false
    setMessagesLoading(true)
    api<ChatMessage[]>(`/api/conversations/${activeId}/messages`)
      .then((data) => {
        if (cancelled) return
        setMessages(data)
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, unread: 0 } : c))
        )
      })
      .catch((e: any) => {
        if (!cancelled) toast.error(e?.message || 'Failed to load messages')
      })
      .finally(() => {
        if (!cancelled) setMessagesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeId])

  // ---- Auto-scroll on new messages ----
  useEffect(() => {
    const el = messagesScrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, messagesLoading])

  // ---- Typing emitter (debounced) ----
  const emitTyping = useCallback(
    (isTyping: boolean) => {
      const socket = socketRef.current
      if (!socket || !user || !activeId) return
      const now = Date.now()
      if (!isTyping || now - lastTypingSentRef.current > 1000) {
        socket emit('typing', {
          conversationId: activeId,
          userId: user.id,
          username: user.username,
          isTyping,
        })
        if (isTyping) lastTypingSentRef.current = now
      }
    },
    [user, activeId]
  )

  const onDraftChange = (v: string) => {
    setDraft(v)
    if (!user || !activeId) return
    if (v.trim()) {
      emitTyping(true)
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current)
      typingStopTimerRef.current = setTimeout(() => emitTyping(false), 2000)
    } else {
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current)
      emitTyping(false)
    }
  }

  // ---- Send message ----
  const send = async () => {
    const content = draft.trim()
    if (!content || !activeId || !user || sending) return
    setSending(true)
    setDraft('')
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current)
    emitTyping(false)
    try {
      const msg = await api<ChatMessage>(`/api/conversations/${activeId}/messages`, {
        method: 'POST',
        json: { content },
      })
      setMessages((prev) => [...prev, msg])
      setConversations((prev) => {
        if (!prev.find((c) => c.id === activeId)) return prev
        return prev.map((c) =>
          c.id === activeId
            ? {
                ...c,
                lastMessage: {
                  id: msg.id,
                  content: msg.content,
                  senderId: msg.senderId,
                  createdAt: msg.createdAt,
                  read: true,
                },
                updatedAt: msg.createdAt,
                unread: 0,
              }
            : c
        )
      })
      socketRef.current?.emit('send-message', {
        id: msg.id,
        conversationId: msg.conversationId,
        senderId: msg.senderId,
        senderUsername: user.username,
        content: msg.content,
        createdAt: msg.createdAt,
      })
    } catch (e: any) {
      toast.error(e?.message || 'Failed to send message')
      setDraft(content)
    } finally {
      setSending(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const selectConversation = (id: string) => {
    if (id === activeId) {
      setShowChatMobile(true)
      return
    }
    setActiveId(id)
    setShowChatMobile(true)
  }

  const backToList = () => setShowChatMobile(false)

  const startConversationWith = (userId: string) => {
    setNewMsgOpen(false)
    navigate('messages', { with: userId })
    loadConversations(userId).then((list) => {
      const target = list.find((x) => x.other.id === userId)
      if (target) {
        setActiveId(target.id)
        setShowChatMobile(true)
      }
      processedAutoOpenRef.current = `with:${userId}`
    })
  }

  const filteredConversations = useMemo(() => {
    if (!search.trim()) return conversations
    const q = search.toLowerCase()
    return conversations.filter((c) => c.other.username.toLowerCase().includes(q))
  }, [conversations, search])

  const otherTyping = activeConv ? typingMap[activeConv.id] : false
  const otherOnline = activeConv ? presence[activeConv.other.id] : undefined

  if (userLoading) {
    return <MessagesSkeleton />
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <Heart className="mx-auto h-12 w-12 text-rose-500/40 mb-4" />
        <h2 className="font-display text-2xl font-semibold">Sign in to message</h2>
        <p className="mt-2 text-muted-foreground">
          HeartSpace DMs are private and warm. Sign in to start a conversation.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl px-2 sm:px-4 md:px-6 py-4 md:py-6">
      <div className="flex h-[calc(100dvh-6rem)] md:h-[calc(100dvh-7rem)] overflow-hidden rounded-2xl border border-border/60 bg-card/60 shadow-sm">
        <aside
          className={cn(
            'w-full md:w-80 lg:w-96 shrink-0 flex-col border-r border-border/60 bg-background/50',
            showChatMobile ? 'hidden md:flex' : 'flex'
          )}
        >
          <ConversationListHeader
            search={search}
            setSearch={setSearch}
            onNewMessage={() => setNewMsgOpen(true)}
          />
          <div className="flex-1 overflow-y-auto scroll-soft">
            {convLoading ? (
              <ConversationListSkeleton />
            ) : filteredConversations.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Users className="mx-auto h-8 w-8 text-rose-500/40 mb-3" />
                <p className="text-sm font-medium">
                  {search ? 'No matches found.' : 'No conversations yet.'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {search
                    ? 'Try a different username.'
                    : 'Tap the pencil to start your first chat.'}
                </p>
              </div>
            ) : (
              <ul className="py-1">
                {filteredConversations.map((c) => (
                  <ConversationListItem
                    key={c.id}
                    conversation={c}
                    active={c.id === activeId}
                    online={presence[c.other.id]}
                    onClick={() => selectConversation(c.id)}
                  />
                ))}
              </ul>
            )}
          </div>
        </aside>

        <section
          className={cn(
            'flex-1 flex-col bg-gradient-to-b from-background to-rose-500/[0.03]',
            showChatMobile ? 'flex' : 'hidden md:flex'
          )}
        >
          {activeConv ? (
            <>
              <ChatHeader
                conversation={activeConv}
                online={otherOnline}
                typing={!!otherTyping}
                onBack={backToList}
              />
              <div
                ref={messagesScrollRef}
                className="flex-1 overflow-y-auto scroll-soft px-3 sm:px-5 py-4"
              >
                {messagesLoading ? (
                  <MessageListSkeleton />
                ) : messages.length === 0 ? (
                  <EmptyChat name={activeConv.other.username} />
                ) : (
                  <MessageList messages={messages} currentUserId={user.id} />
                )}
              </div>
              <ChatInput
                draft={draft}
                onChange={onDraftChange}
                onKeyDown={onKeyDown}
                onSend={send}
                sending={sending}
              />
            </>
          ) : (
            <EmptyChatHero />
          )}
        </section>
      </div>

      <NewMessageDialog
        open={newMsgOpen}
        onOpenChange={setNewMsgOpen}
        onPick={startConversationWith}
      />
    </div>
  )
}

function ConversationListHeader({
  search,
  setSearch,
  onNewMessage,
}: {
  search: string
  setSearch: (v: string) => void
  onNewMessage: () => void
}) {
  return (
    <div className="p-3 border-b border-border/60 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold leading-none">Messages</h2>
