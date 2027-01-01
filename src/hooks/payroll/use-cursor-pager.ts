"use client"

import { useState } from "react"

/** Pages already fetched before the one in `cursor`; both reset to the first page whenever `filterKey` changes ("Load more" appends). */
export function useCursorPager<T>(filterKey: string) {
  const [loaded, setLoaded] = useState<T[]>([])
  const [cursor, setCursor] = useState("")
  const [seenKey, setSeenKey] = useState(filterKey)
  if (seenKey !== filterKey) {
    setSeenKey(filterKey)
    setLoaded([])
    setCursor("")
  }
  return {
    cursor,
    view(page: { data: T[]; nextCursor: string } | undefined) {
      const rows = [...loaded, ...(page?.data ?? [])]
      const nextCursor = page?.nextCursor ?? ""
      return {
        rows,
        nextCursor,
        loadedCount: loaded.length,
        loadMore: () => {
          setLoaded(rows)
          setCursor(nextCursor)
        },
      }
    },
  }
}
