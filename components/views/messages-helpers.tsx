'use client'

import { useEffect, useState } from 'react'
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
import { cn } from '@/lib/utils'
import { api, timeAgo } from '@/lib/api'
import {
  ArrowLeft,
  Send,
  Search,
  PenSquare,
  Heart,
  MessageCircleHeart,
  Loader2,
} from 'lucide-react'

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

export interface Conversation {
  id: string
  other: OtherUser
  lastMessage: LastMessage | null
  updatedAt: string
  unread: number
}

export interface ChatMessage {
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

function formatTime(date: string | Date) {
  const d = typeof date === 'string' ? new Date(date) : date
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function ConversationListHeader({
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
          <p className="text-[11px] text-muted-foreground mt-1">Whisper to a kindred heart.</p>
        </div>
        <Button size="icon" variant="ghost" onClick={onNewMessage} aria-label="New message">
          <PenSquare className="h-4 w-4" />
        </Button>
      </div>
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search"
          className="pl-8 h-9"
        />
      </div>
    </div>
  )
}

export function ConversationListItem({
  conversation,
  active,
  online,
  onClick,
}: {
  conversation: Conversation
  active: boolean
  online?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/50',
        active && 'bg-muted/60'
      )}
    >
      <div className="relative">
        <UserAvatar
          username={conversation.other.username}
          avatarUrl={conversation.other.avatarUrl}
          className="h-10 w-10"
        />
        {online && (
          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium truncate">@{conversation.other.username}</span>
          {conversation.lastMessage && (
            <span className="text-[10px] text-muted-foreground shrink-0">
              {timeAgo(conversation.lastMessage.createdAt)}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground truncate">
          {conversation.lastMessage?.content || 'Say hello'}
        </p>
      </div>
      {conversation.unread > 0 && (
        <span className="h-5 min-w-5 px-1 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center">
          {conversation.unread}
        </span>
      )}
    </button>
  )
}

export function ChatHeader({
  conversation,
  online,
  typing,
  onBack,
}: {
  conversation: Conversation
  online?: boolean
  typing: boolean
  onBack: () => void
}) {
  return (
    <div className="flex items-center gap-3 px-3 sm:px-4 py-3 border-b border-border/60">
      <Button size="icon" variant="ghost" className="md:hidden" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <UserAvatar
        username={conversation.other.username}
        avatarUrl={conversation.other.avatarUrl}
        className="h-9 w-9"
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium truncate">@{conversation.other.username}</p>
        <p className="text-[11px] text-muted-foreground">
          {typing ? 'typing...' : online ? 'Online' : 'Offline'}
        </p>
      </div>
    </div>
  )
}

export function MessageList({
  messages,
  currentUserId,
}: {
  messages: ChatMessage[]
  currentUserId: string
}) {
  return (
    <div className="space-y-2">
      {messages.map((m) => {
        const mine = m.senderId === currentUserId
        return (
          <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[75%] rounded-2xl px-3 py-2 text-sm',
                mine ? 'bg-rose-500 text-white' : 'bg-muted'
              )}
            >
              <p className="whitespace-pre-wrap break-words">{m.content}</p>
              <p
                className={cn(
                  'text-[10px] mt-1',
                  mine ? 'text-white/70' : 'text-muted-foreground'
                )}
              >
                {formatTime(m.createdAt)}
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ChatInput({
  draft,
  onChange,
  onKeyDown,
  onSend,
  sending,
}: {
  draft: string
  onChange: (v: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onSend: () => void
  sending: boolean
}) {
  return (
    <div className="p-3 border-t border-border/60 flex items-end gap-2">
      <Textarea
        value={draft}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Write a message..."
        rows={1}
        className="min-h-[40px] max-h-32 resize-none"
      />
      <Button
        size="icon"
        onClick={onSend}
        disabled={sending || !draft.trim()}
        className="shrink-0 bg-rose-500 hover:bg-rose-600"
      >
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
      </Button>
    </div>
  )
}

export function EmptyChatHero() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
      <MessageCircleHeart className="h-12 w-12 text-rose-500/40 mb-3" />
      <h3 className="font-display text-xl font-semibold">Your conversations</h3>
      <p className="text-sm text-muted-foreground mt-1 max-w-sm">
        Pick a chat on the left, or start a new one.
      </p>
    </div>
  )
}

export function EmptyChat({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12">
      <Heart className="h-8 w-8 text-rose-500/40 mb-2" />
      <p className="text-sm text-muted-foreground">No messages with @{name} yet. Say hello.</p>
    </div>
  )
}

export function NewMessageDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onPick: (userId: string) => void
}) {
  const [q, setQ] = useState('')
  const [users, setUsers] = useState<SearchUser[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const data = await api<SearchUser[]>(`/api/users?q=${encodeURIComponent(q)}`)
        setUsers(Array.isArray(data) ? data : (data as any)?.users ?? [])
      } catch {
        setUsers([])
      } finally {
        setLoading(false)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q, open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New message</DialogTitle>
          <DialogDescription>Find someone by username.</DialogDescription>
        </DialogHeader>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search username" />
        <div className="max-h-60 overflow-y-auto space-y-1 mt-2">
          {loading && <p className="text-xs text-muted-foreground px-1">Searching...</p>}
          {!loading &&
            users.map((u) => (
              <button
                key={u.id}
                type="button"
                className="w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-muted text-left"
                onClick={() => onPick(u.id)}
              >
                <UserAvatar username={u.username} avatarUrl={u.avatarUrl} className="h-8 w-8" />
                <span className="text-sm font-medium">@{u.username}</span>
              </button>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function MessagesSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="h-[calc(100dvh-7rem)] rounded-2xl border border-border/60 p-4">
        <Skeleton className="h-full w-full rounded-xl" />
      </div>
    </div>
  )
}

export function ConversationListSkeleton() {
  return (
    <div className="p-3 space-y-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-40" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function MessageListSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className={i % 2 === 0 ? 'flex justify-start' : 'flex justify-end'}>
          <Skeleton className={cn('h-10 rounded-2xl', i % 2 === 0 ? 'w-48' : 'w-56')} />
        </div>
      ))}
    </div>
  )
}
