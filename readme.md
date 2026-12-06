# 🖼️ VisionVault

<div align="center">

**AI-Powered Photo Management Platform**

*Organize, search, and rediscover your memories — intelligently.*

![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)

[Features](#-features) • [Architecture](#-architecture) • [Quick Start](#-quick-start) • [API Docs](#-api-reference) • [Deployment](#-deployment)

</div>

---

## 📖 Overview

VisionVault is a self-hosted, AI-powered photo management platform that brings intelligence to your photo library. It automatically detects duplicates, categorizes photos, recognizes faces, extracts text from documents, and lets you search your library using plain English.

Images are stored in Cloudinary (or on local disk for development), and heavy AI processing runs in asynchronous background queues, so uploads and search stay responsive. Includes vector search and a modern React frontend.

---

## ✨ Features

| Feature | Description |
|---|---|
| 🗂️ **Smart Categorization** | AI automatically sorts photos into People, Travel, Food, Documents, Pets, Nature, and more |
| 🔍 **NLP Search** | Search using natural language — *"photos from Goa trip 2023"* or *"receipts from last month"* |
| 👤 **Face Recognition** | Automatically groups photos by individual faces; name a person and search *"photos with Priya"* |
| 📄 **Document Detection** | Identifies Aadhaar, PAN, invoices, prescriptions, certificates, and more |
| 🔁 **Duplicate Detection** | Finds exact and near-duplicate images using perceptual hashing, with a Duplicates page to keep one and delete the rest |
| 📅 **Event Grouping** | Clusters photos into life events based on time, location, and visual similarity |
| 🧠 **OCR** | Extracts text from images for full-text search inside photos |
| 🗺️ **Travel Memories** | Visualizes your travel history with location-based event grouping |
| 📅 **Photo dates & GPS** | Reads EXIF capture time and location on upload (used by events, memories and date search) |
| ⚡ **Async processing** | Redis (BullMQ) queues and background workers handle AI processing off the request path; failed photos can be re-processed from the gallery |
| 📸 **Google Photos Sync** | Planned, not built yet |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Frontend (React + Vite)               │
│         TypeScript · TailwindCSS · TanStack Query            │
└────────────────────────┬────────────────────────────────────┘
                         │ REST API
┌────────────────────────▼────────────────────────────────────┐
│                     Backend (Node.js + Express)              │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ Auth Module  │  │ Images Module│  │  Search Module   │  │
│  │  JWT + BCrypt│  │  Upload/CRUD │  │  Hybrid NLP      │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │Events Module │  │Memories Module│  │  Faces Module   │  │
│  │ Clustering   │  │  Highlights  │  │  Recognition     │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
└──────┬──────────────────────┬──────────────────────┬────────┘
       │                      │                      │
┌──────▼──────┐    ┌──────────▼──────┐   ┌──────────▼──────┐
│  PostgreSQL  │    │  Redis + BullMQ │   │     Qdrant      │
│  (Prisma ORM)│    │  Job Queues     │   │  Vector Search  │
└─────────────┘    └─────────────────┘   └─────────────────┘
                            │
              ┌─────────────▼─────────────┐
              │      AI Workers            │
              │  CLIP · OCR · Face · HASH  │
              └───────────────────────────┘
                            │
              ┌─────────────▼─────────────┐
              │        Cloudinary          │
              │   Image Storage & CDN      │
              └───────────────────────────┘
```

### Tech Stack

**Backend**
- **Runtime:** Node.js 18+ (ESM)
- **Framework:** Express.js
- **ORM:** Prisma with PostgreSQL
- **Queue:** BullMQ + Redis
- **Vector DB:** Qdrant (semantic search)
- **AI/ML:** CLIP (image embeddings), Tesseract (OCR), face-api.js (face detection)
- **Storage:** Cloudinary

**Frontend**
- **Framework:** React 18 + Vite
- **Language:** TypeScript
- **Styling:** TailwindCSS
- **State:** TanStack Query + Zustand

---

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- PostgreSQL, Redis and Qdrant (`Backend/docker-compose.yml` starts all three)
- A [Cloudinary](https://cloudinary.com) account for production (optional locally: without it, uploads are saved to `Backend/uploads/`)

### 1. Clone the Repository

```bash
git clone https://github.com/adityasingh210/VisionVault.git
cd VisionVault
```

### 2. Environment Setup

```bash
cp Backend/.env.example Backend/.env      # then fill in the secrets
cp Frontend/.env.example Frontend/.env    # optional for local dev
```

`Backend/.env.example` lists every variable with a comment. For local dev you only need `DATABASE_URL`, `REDIS_URL`, `QDRANT_URL`, `FRONTEND_URL` and the three 32+ character secrets (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`).

### 3. Run locally

```bash
# PostgreSQL, Redis, Qdrant
cd Backend && docker compose up -d

# Backend
npm install                 # also runs prisma generate
npx prisma migrate deploy
npm run dev                 # API on http://localhost:3000
npm run worker:dev          # AI worker (new terminal): downloads CLIP on first run

# Frontend (new terminal)
cd ../Frontend
npm install
npm run dev                 # http://localhost:5173, proxies /api to :3000
```

Open [http://localhost:5173](http://localhost:5173)

---

## 🐳 Deployment

The app has three parts:

| Part | Where | Notes |
|---|---|---|
| Frontend | Vercel (`Frontend/`, `vercel.json` included) | Set `VITE_API_URL=https://<api>.onrender.com/api` |
| API | Render web service (`render.yaml` included) | ~370 MB RAM in production after the CLIP text model loads, fits the free plan |
| AI worker | Any host with ~1.5 GB RAM (`Backend/Dockerfile`) | CLIP + OCR + face models use ~1.2 GB, more than Render's free/starter plans. Options: a Hugging Face Docker Space, a paid Render instance, or your own machine (`npm run worker`) |

Managed services: Postgres (Neon / Render / Supabase, add `?sslmode=require`), Redis (`REDIS_URL`; BullMQ polls often, so prefer a plan without a low daily command cap), Qdrant Cloud, Cloudinary.

Set `FRONTEND_URL` on the API to the Vercel URL (comma-separate several). In production the refresh-token cookie is `SameSite=None; Secure` so it works across the Vercel and Render domains.

If one machine has enough RAM, `RUN_WORKER_IN_PROCESS=true` runs the worker inside the API process.

### Environment Variables for Production

| Variable | Description | Required |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | ✅ |
| `REDIS_URL` | Redis URL (or `REDIS_HOST`/`PORT`/`USERNAME`/`PASSWORD`) | ✅ |
| `QDRANT_URL` / `QDRANT_API_KEY` | Qdrant vector DB | ✅ |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET` | 32+ characters each | ✅ |
| `FRONTEND_URL` | Allowed frontend origin(s) | ✅ |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | Image storage | ✅ in production |
| `RUN_WORKER_IN_PROCESS` | Run the AI worker inside the API | ⬜ Optional |

The worker needs the same `DATABASE_URL`, `REDIS_URL`, `QDRANT_*` and `CLOUDINARY_*` values.

After upgrading an existing deployment, run `npm run recategorize` once: before the category fix every photo was tagged "other".

---

## 📡 API Reference

### Authentication

```http
POST   /api/auth/register       # Create account
POST   /api/auth/login          # Login, get JWT
POST   /api/auth/refresh        # Refresh access token
POST   /api/auth/logout         # Logout
GET    /api/auth/me             # Get current user
PATCH  /api/auth/me             # Update display name
```

### Images

```http
GET    /api/images              # List all images (paginated)
POST   /api/images/upload       # Upload single image
POST   /api/images/upload/batch # Upload multiple images
GET    /api/images/:id          # Get image by ID
GET    /api/images/:id/status   # AI processing status per job
POST   /api/images/:id/reprocess # Re-run the AI pipeline for one image
GET    /api/images/duplicates   # Exact / near-duplicate groups
GET    /api/images/search/ocr?q= # Full-text search inside photos
DELETE /api/images/:id          # Delete image
DELETE /api/images/bulk         # Delete up to 100 images
```

### Search

```http
GET    /api/search?q=<query>    # NLP hybrid search
```

**Example queries:**
- `sunset beach goa`
- `aadhaar pan card document`
- `birthday party with family 2023`
- `food dinner restaurant`

### Categories

```http
GET    /api/categories                  # List all categories with counts
GET    /api/categories/:slug/images     # Images in a category
```

**Available category slugs:** `people`, `selfie`, `documents`, `food`, `travel`, `dogs`, `cats`, `birds`, `pets`, `nature`, `screenshots`, `vehicles`, `buildings`, `other`

### Faces

```http
GET    /api/faces/clusters              # All face clusters (people)
GET    /api/faces/clusters/:id          # Cluster detail + images
PATCH  /api/faces/clusters/:id          # Label a person
```

### Events

```http
GET    /api/events                      # List all detected events
GET    /api/events/:id                  # Event detail
GET    /api/events/:id/images           # Images in an event
POST   /api/events/rebuild              # Trigger event re-clustering
```

### Memories

```http
GET    /api/memories/highlights         # Dashboard highlights
GET    /api/memories/people             # Most photographed people
GET    /api/memories/events             # Top events
GET    /api/memories/documents          # Important documents
GET    /api/memories/monthly            # Photos by month
GET    /api/memories/travel             # Travel summary
```

---

## 🧠 How the AI Works

### Image Categorization
Uses **CLIP (clip-vit-base-patch32)** to generate image embeddings and compare them against category text embeddings. Softmax scoring (temperature 0.01, CLIP's own logit scale) assigns up to two categories.

### NLP Search (Hybrid)
Combines these signals with weighted scoring (a date-only query such as *"june 2023"* lists photos taken in that range):
| Signal | Weight | How |
|---|---|---|
| Semantic | 40% | CLIP text→image vector similarity via Qdrant |
| OCR Text | 30% | Full-text match on extracted text |
| Category | 15% | Query classified into a category with CLIP |
| Events | 10% | Event title keyword matching |
| Faces | 5% | Named face cluster matching |

### Event Detection
1. **Time bucketing** — groups images taken within 6 hours
2. **Location merging** — merges groups within 50km
3. **Visual similarity** — CLIP centroid cosine similarity (threshold: 0.82)
4. **Face reinforcement** — merges groups sharing 2+ common people

### Face Recognition
- Detects faces using **face-api.js**
- Generates 128-dimension face descriptors
- Clusters faces by Euclidean distance between descriptors (≤ 0.5 = same person, configurable with `FACE_MATCH_MAX_DISTANCE`)
- People page shows a face crop for each person; you can name them

### OCR
- Uses **Tesseract.js** with English + Hindi trained models
- Extracts raw text stored for full-text search
- Classifies document type (Aadhaar, PAN, invoice, medical, etc.)

---

## 📁 Project Structure

```
visionvault/
├── Backend/
│   ├── src/
│   │   ├── ai/                 # CLIP, OCR, face, category, search services
│   │   ├── config/             # DB, Redis, Qdrant, Cloudinary config
│   │   ├── lib/                # JWT, crypto, errors, logger
│   │   ├── middleware/         # Auth, rate limiter, upload, validation
│   │   ├── modules/            # Feature modules (auth, images, events...)
│   │   └── workers/            # BullMQ queues and job processors
│   ├── prisma/
│   │   └── schema.prisma       # Database schema
│   ├── docker-compose.yml
│   └── package.json
│
├── Frontend/
│   ├── src/
│   │   ├── api/                # Axios clients and API functions
│   │   ├── components/         # Reusable UI components
│   │   ├── hooks/              # React Query hooks (useApi.ts)
│   │   ├── pages/              # Route pages
│   │   ├── store/              # Zustand stores
│   │   └── types/              # TypeScript type definitions
│   └── package.json
│
└── README.md
```

---

## ⚙️ Background Jobs

VisionVault processes images asynchronously using BullMQ queues:

| Job | Description |
|---|---|
| `EMBEDDING` | Generates CLIP vector embedding, stored in Qdrant |
| `CATEGORY` | Classifies image into category using CLIP |
| `OCR` | Extracts text using Tesseract |
| `FACE` | Detects and clusters faces |
| `HASH` | Computes perceptual hash for duplicate detection |
| `CLUSTER` | Groups faces across the library |
| `EVENT` | Clusters images into life events |

Jobs run in a separate worker process and retry automatically on failure.

---

## 🔒 Security

- JWT-based authentication with short-lived access tokens (15 min) and refresh tokens (7 days)
- Passwords hashed with bcrypt (12 rounds)
- Rate limiting on auth endpoints
- All routes protected via `authenticate` middleware
- Images scoped strictly to the authenticated user

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'Add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

<div align="center">

Built with ❤️ · Powered by CLIP, Qdrant, and React

</div>
