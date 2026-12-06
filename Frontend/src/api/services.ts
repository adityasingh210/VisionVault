import { api } from './client'
import type {
  SearchResult,
  FaceCluster,
  FaceClusterDetail,
  Category,
  Image,
  PhotoEvent,
  PhotoEventDetail,
  MemoriesOverview,
  MemoryPerson,
  MemoryEvent,
  DocumentsOverview,
  MemoryMonthly,
  MemoryTravel,
} from '@/types'

export const searchApi = {
  search: async (q: string): Promise<SearchResult> => {
    const { data } = await api.get<SearchResult>('/search', { params: { q } })
    return data
  },
}

export const facesApi = {
  // Confirmed shape: { clusters: [{ id, label, faceCount, representativeImage, createdAt }] }
  getClusters: async (): Promise<FaceCluster[]> => {
    const { data } = await api.get<{ clusters: FaceCluster[] }>('/faces/clusters')
    return data.clusters
  },

  getCluster: async (id: string): Promise<FaceClusterDetail> => {
    // Backend returns the cluster object directly — { id, label, createdAt, faces }
    // — not wrapped in { cluster: ... }. `faces` is an array of face-detection
    // records (bbox + nested `image`), not photos directly, so pull the image
    // out of each face for the photo grid.
    const { data } = await api.get<{
      id: string
      label?: string | null
      createdAt?: string
      faces: { id: string; image: Image }[]
    }>(`/faces/clusters/${id}`)
    return { id: data.id, label: data.label, images: data.faces.map((f) => f.image) }
  },

  rename: async (id: string, label: string | null): Promise<{ id: string; label: string | null }> => {
    const { data } = await api.patch(`/faces/clusters/${id}`, { label })
    return data
  },
}

export const categoriesApi = {
  getAll: async (): Promise<Category[]> => {
    const { data } = await api.get<{ categories: Category[] }>('/categories')
    return data.categories
  },

  getImages: async (slug: string): Promise<Image[]> => {
    const { data } = await api.get<{ images: Image[] }>(`/categories/${slug}/images`)
    return data.images
  },
}
export const eventsApi = {
  getAll: async (): Promise<PhotoEvent[]> => {
    const { data } = await api.get<{ events: PhotoEvent[] }>('/events')
    return data.events
  },

  getById: async (id: string): Promise<PhotoEventDetail> => {
    const { data } = await api.get<{ event: PhotoEventDetail }>(`/events/${id}`)
    return data.event
  },

  rebuild: async (): Promise<void> => {
    await api.post('/events/rebuild')
  },
}

// /memories/people, /events, /monthly, /travel wrap their payload as
// { data: [...], total? } — but that isn't guaranteed to always be an array
// (highlights/documents already turned out not to be), so keep this guard
// for these too.
function toArray<T>(value: T[] | T | null | undefined): T[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

interface RawMemoryPerson {
  clusterId?: string
  id?: string
  label?: string | null
  name?: string
  imageCount?: number
  coverImage?: Image | null
}

interface RawMemoryEvent {
  eventId?: string
  id?: string
  title: string
  imageCount?: number
}

interface RawMemoryMonthly {
  key?: string
  month: number | string
  imageCount?: number
  previewImages?: Image[]
  images?: Image[]
}

export const memoriesApi = {
  // Single dashboard-style stats object, not an array — see MemoriesOverview.
  getHighlights: async (): Promise<MemoriesOverview> => {
    const { data } = await api.get<{ data: MemoriesOverview }>('/memories/highlights')
    return data.data
  },

  // The backend returns { clusterId, label, imageCount, coverImage }; the
  // page read person.id / person.name, so every card was "Unknown" and React
  // keys were all undefined.
  getPeople: async (): Promise<MemoryPerson[]> => {
    const { data } = await api.get<{ data: RawMemoryPerson[] | RawMemoryPerson }>('/memories/people')
    return toArray(data.data).map((p) => ({
      id: p.clusterId ?? p.id ?? '',
      name: p.label ?? p.name ?? undefined,
      imageCount: p.imageCount,
      coverImage: p.coverImage ?? null,
    }))
  },

  getEvents: async (): Promise<MemoryEvent[]> => {
    const { data } = await api.get<{ data: RawMemoryEvent[] | RawMemoryEvent }>('/memories/events')
    return toArray(data.data).map((e) => ({
      id: e.eventId ?? e.id ?? '',
      title: e.title,
      imageCount: e.imageCount,
    }))
  },

  // Grouped by document type, not a flat array — see DocumentsOverview.
  getDocuments: async (): Promise<DocumentsOverview> => {
    const { data } = await api.get<{ data: DocumentsOverview }>('/memories/documents')
    return data.data
  },

  // Backend shape: { year, month (number), key "YYYY-MM", imageCount,
  // previewImages }. The page expected { month: string, images } and crashed
  // the whole Memories page on m.images[0].
  getMonthly: async (): Promise<MemoryMonthly[]> => {
    const { data } = await api.get<{ data: RawMemoryMonthly[] | RawMemoryMonthly }>('/memories/monthly')
    return toArray(data.data).map((m) => ({
      month: m.key ? `${m.key}-01` : String(m.month),
      images: m.previewImages ?? m.images ?? [],
      imageCount: m.imageCount ?? (m.previewImages ?? m.images ?? []).length,
    }))
  },

  // Backend returns { tripCount, totalImages, visitedPlaces, trips } (an
  // object, not a list), so the Travel section was always empty.
  getTravel: async (): Promise<MemoryTravel[]> => {
    const { data } = await api.get<{ data: { trips?: { title: string; imageCount?: number }[] } }>('/memories/travel')
    return (data.data?.trips ?? []).map((t) => ({ location: t.title, imageCount: t.imageCount }))
  },
}