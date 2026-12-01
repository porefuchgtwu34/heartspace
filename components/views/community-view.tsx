'use client'

import { Heart } from 'lucide-react'

export function CommunityView() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16 text-center">
      <Heart className="mx-auto h-10 w-10 text-rose-500/40 mb-4" />
      <h2 className="font-display text-2xl font-semibold">Community</h2>
      <p className="mt-2 text-muted-foreground">
        Circles and shared stories are coming back online. Check back soon.
      </p>
    </div>
  )
}
