import { useState } from 'react'
import { Copy, Loader2, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/layout/EmptyState'
import { useDuplicates, useBulkDeleteImages } from '@/hooks/useApi'
import { getThumbnailUrl } from '@/lib/cloudinary'
import { getApiErrorMessage } from '@/api/client'
import { cn, formatBytes } from '@/lib/utils'
import type { DuplicateGroup } from '@/api/images'

function GroupCard({
  group,
  onDelete,
  deleting,
}: {
  group: DuplicateGroup
  onDelete: (ids: string[]) => void
  deleting: boolean
}) {
  // Keep the oldest upload by default; the rest are pre-selected for removal.
  const [keepId, setKeepId] = useState(group.images[0]?.id)
  const removeIds = group.images.filter((i) => i.id !== keepId).map((i) => i.id)

  return (
    <div className="rounded-2xl border border-border bg-surface-1 p-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Badge variant={group.type === 'EXACT' ? 'default' : 'secondary'}>
            {group.type === 'EXACT' ? 'Exact copy' : 'Looks the same'}
          </Badge>
          <span className="text-xs text-muted-foreground">{group.images.length} photos</span>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={deleting || removeIds.length === 0}
          onClick={() => onDelete(removeIds)}
          className="gap-1.5"
        >
          {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
          Delete {removeIds.length}, keep 1
        </Button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
        {group.images.map((img) => {
          const keep = img.id === keepId
          return (
            <button
              key={img.id}
              type="button"
              onClick={() => setKeepId(img.id)}
              aria-pressed={keep}
              className={cn(
                'relative aspect-square overflow-hidden rounded-xl border-2 text-left transition-all',
                keep ? 'border-primary ring-2 ring-primary/30' : 'border-transparent opacity-70 hover:opacity-100'
              )}
            >
              <img
                src={getThumbnailUrl(img.cloudinaryUrl || img.url)}
                alt={img.filename || 'Photo'}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-[11px] text-white">
                <div className="truncate">{img.filename}</div>
                <div className="text-white/70">
                  {img.width && img.height ? `${img.width}×${img.height}` : ''}
                  {img.fileSize ? ` · ${formatBytes(Number(img.fileSize))}` : ''}
                </div>
              </div>
              {keep && (
                <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  <CheckCircle2 size={11} /> Keep
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function DuplicatesPage() {
  const { data, isLoading, isError, error } = useDuplicates()
  const bulkDelete = useBulkDeleteImages()
  const [pendingGroup, setPendingGroup] = useState<string | null>(null)

  const handleDelete = (groupId: string, ids: string[]) => {
    setPendingGroup(groupId)
    bulkDelete.mutate(ids, { onSettled: () => setPendingGroup(null) })
  }

  return (
    <div className="min-h-full p-6 lg:p-8 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-foreground mb-1">Duplicates</h1>
          <p className="text-sm text-muted-foreground">
            Exact copies and near-identical photos found while processing your uploads. Tap a photo to choose which one to keep.
          </p>
        </div>
        {data && data.totalGroups > 0 && (
          <div className="text-sm text-muted-foreground">
            {data.totalGroups} {data.totalGroups === 1 ? 'group' : 'groups'} · {data.removableCount} removable
          </div>
        )}
      </div>

      {bulkDelete.isError && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertCircle size={14} /> {getApiErrorMessage(bulkDelete.error)}
        </div>
      )}

      {isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-56 rounded-2xl" />
          ))}
        </div>
      )}

      {isError && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <AlertCircle size={22} className="text-destructive mb-3" />
          <p className="text-sm text-muted-foreground">{getApiErrorMessage(error)}</p>
        </div>
      )}

      {data && data.groups.length === 0 && (
        <EmptyState
          icon={Copy}
          title="No duplicates"
          description="When you upload the same photo twice, or two near-identical shots, they'll show up here."
        />
      )}

      {data && data.groups.length > 0 && (
        <div className="space-y-4">
          {data.groups.map((g) => (
            <GroupCard
              key={g.id}
              group={g}
              deleting={pendingGroup === g.id}
              onDelete={(ids) => handleDelete(g.id, ids)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
