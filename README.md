<div align="center">

# Mosaic · Angular

### Find your next favorite film.

An Angular frontend for discovering movies, building a watchlist, and joining the conversation.

**Angular 22 · TypeScript · Angular CLI**

</div>

---

## What you can do

| Discover | Refine | Save | Discuss |
| --- | --- | --- | --- |
| Explore a paginated movie catalogue with posters, release details, and review scores. | Search titles, browse genres, and combine advanced filters or sorting. | Keep a persistent watchlist, with separate lists for guests and signed-in accounts. | Read movie comments, search by author, and add, edit, or delete your own comments. |

### Built around the MFlix collection

- **A richer movie view:** See IMDb, Metacritic, and Rotten Tomatoes scores alongside cast, directors, genres, and release information.
- **Flexible discovery:** Filter by title, plot, director, cast, content rating, movie type, release year, runtime, and review scores.
- **Account options:** Register, sign in, and sign out. Guests can browse and keep a local watchlist without an account.
- **Persistent by design:** Watchlists and the signed-in session are stored in browser local storage. Guest and account watchlists remain separate on that browser.
- **Backend-powered catalogue:** Movie search, filtering, sorting, and pagination run against the full collection through the API. Watchlist filtering runs over saved movies in the browser.

> **Current scope:** The discovery screen at `/` includes the working movie details dialog and watchlist experience. The separate `/movies/:id` and `/watchlist` route screens are scaffolds and are not yet implemented.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | Angular 22, TypeScript |
| Build and development | Angular CLI |
| Styling | SCSS |
| Unit and integration tests | Jasmine, Karma |
| Browser tests | Playwright |
| API and data | Separate Node.js / Express backend with MongoDB |

## Get started

### Requirements

- Node.js and npm
- The MFlix backend running at `http://localhost:5000`
- Docker, if you want to use the backend's local demo environment

### 1. Start the backend

The backend is maintained as a separate project. Follow its README for the full setup and Atlas options.

For the quickest local start, run this from the backend project directory:

```powershell
npm run docker:up
```

This starts the API and MongoDB with 100 sample MFlix movies. The API is available at `http://localhost:5000`.

### 2. Run Mosaic

From this project directory:

```bash
npm install
npm start
```

Open [http://localhost:4200](http://localhost:4200). The Angular development proxy forwards `/api` and `/health` requests to the backend at `http://localhost:5000`.

If the backend is unavailable, the application can still start, but API-backed features need a working backend connection.

## Configuration

No frontend API environment variables are required for local development. The proxy configuration is in [proxy.conf.json](./proxy.conf.json).

For production, route `/api` and `/health` requests through the frontend host to the backend where possible. The backend does not currently enable CORS; if you deploy the apps on separate origins, add explicit CORS middleware to the backend with an allowlist of trusted frontend origins.

Keep MongoDB connection strings and server-side secrets in the backend environment, never in the Angular app.

## API overview

The frontend uses these backend routes:

| Method | Route | Use |
| --- | --- | --- |
| `GET` | `/api/movies` | Paginated catalogue, search, filters, and sorting |
| `GET` | `/api/movies/:id` | Movie details |
| `GET` | `/api/movies/genres` | Available genres |
| `GET` | `/api/comments` | Paginated comments for a movie |
| `POST` | `/api/comments` | Add a comment |
| `PUT` | `/api/comments/:id` | Edit your comment |
| `DELETE` | `/api/comments/:id` | Delete your comment |
| `POST` | `/api/users` | Register |
| `POST` | `/api/users/login` | Sign in |
| `POST` | `/api/users/logout` | Sign out |

Movie requests use a default page size of 30; comment requests use 20. Genre options are loaded from the API, and selecting multiple genres requires a movie to match each one. Comments are readable without an account; the backend enforces authentication and comment ownership for protected actions.

## Project structure

```text
src/app/
├── core/                 Auth API client and session-expiry interceptor
├── layout/               Shared application shell
├── features/
│   ├── discover/         Implemented movie discovery experience
│   ├── movies/           Movie-detail route scaffold
│   └── watchlist/        Watchlist route scaffold
└── shared/               Reserved for reusable UI

tests/
├── unit/                 Jasmine unit tests
├── integration/          Routed application tests
└── e2e/                  Playwright browser scenarios
```

The discovery screen currently contains the movie details and watchlist interactions. Those experiences are separate routes in the app structure, but their route components remain scaffolds.

## Tests and checks

### Unit and integration tests

```bash
npm test
npm run test:coverage
```

The complete unit and integration suite enforces a minimum of **95% branch coverage**.

### Browser tests

Install Chromium once if it is not already available:

```bash
npx playwright install chromium
```

Run the end-to-end suite:

```bash
npm run test:e2e
```

Playwright starts the Angular development server automatically. The browser scenarios stub API responses, so they can run without the backend or MongoDB.

### Build

```bash
npm run build
```

For a development build that rebuilds on file changes:

```bash
npm run watch
```
