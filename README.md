# Mosaic – Angular Frontend

Mosaic is a movie discovery and review application built with Angular 22 and TypeScript. It provides an interactive interface for exploring the MFlix movie collection, with advanced search and filtering, personalised watchlists, user authentication, and movie discussions.

The frontend communicates with a separate REST API provided by the MFlix backend. Database access, authentication, and authorisation are handled server-side.

## Features

- **Movie discovery:** Browse a paginated movie catalogue with search, genre filtering, and sorting.
- **Advanced search:** Filter movies by title, plot, director, cast, content rating, movie type, release year, runtime, and review scores.
- **Movie details:** Explore movie information, including IMDb ratings, Rotten Tomatoes audience and critic scores, and review counts.
- **Personal watchlists:** Save movies to a watchlist, with separate lists for guest users and authenticated accounts.
- **User authentication:** Register accounts, log in, and log out to access account-specific functionality.
- **Movie discussions:** Read and submit comments. Authenticated users can edit and delete their own comments.
- **Server-side filtering:** Search, filtering, sorting, and pagination are applied across the complete movie collection rather than only the currently displayed page.
- **Persistent preferences:** Watchlists are saved in browser local storage and restored between sessions.

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | Angular 22, TypeScript |
| Build tooling | Angular CLI |
| Unit and integration testing | Jasmine, Karma |
| Browser testing | Playwright |
| Backend | Node.js, Express, TypeScript |
| Database | MongoDB |

## Getting Started

The frontend requires the MFlix backend to be running. The backend provides the REST API and handles all database connections; the frontend never connects directly to MongoDB.

There are two ways to run the backend locally.

### 1. Start the backend

#### Option A: Docker (Recommended)

The backend includes a Docker Compose configuration that starts the API and a local MongoDB instance, with sample movie data initialised automatically.

From the backend project directory, run:

```powershell
npm run docker:up
```

This starts both services and initialises 100 sample MFlix movies in the `mflix_test` database.

Verify the services are running with:

```powershell
docker compose ps
```

The API will be available at `http://localhost:5000`.

No manual MongoDB configuration or backend `.env` file is required for this option.

**Existing Docker installations:** If you have a volume from an earlier version of the demo, run `npm run docker:reset` from the backend project directory to replace its movies, comments, and users with the updated sample data. This preserves the volume but discards existing changes in those collections.

#### Option B: MongoDB Atlas

Alternatively, the backend can connect to an existing MongoDB Atlas cluster.

From the backend project directory:

1. Copy `.env.example` to `.env` if you haven't already:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Configure the following environment variables:

   - `MONGODB_URI`: Your MongoDB Atlas connection string, without a database name at the end.
   - `DATABASE_SELECTION=/mflix_test`
   - `JWT_SECRET`: A secret used for authentication tokens.

3. In MongoDB Atlas, allow connections from your development machine and ensure your database user has the necessary permissions.

4. Start the backend:

   ```bash
   npm run dev
   ```

The API will be available at `http://localhost:5000`.

To populate the development database with sample data, load the `sample_mflix` dataset into your Atlas cluster and use the backend's `POST /api/testreset/reset` endpoint.

**Warning:** This reset operation replaces the movies, comments, and users in `mflix_test`. Only use it with disposable development data.

If switching from Docker to Atlas, stop the Docker services first:

```powershell
npm run docker:down
```

This stops the containers without deleting the persistent database volume.

### 2. Install and run the frontend

From the Angular project directory, install the dependencies:

```bash
npm install
```

Start the Angular development server:

```bash
npm start
```

Open the application in your browser:

[http://localhost:4200](http://localhost:4200)

The Angular development proxy forwards `/api` and `/health` requests to the backend at `http://localhost:5000`. No additional frontend API configuration is required for local development.

If the backend is unavailable, Angular can still start, but API-backed functionality requires a working backend connection.

## Configuration and API Integration

The frontend communicates with the backend through relative `/api` URLs.

### Development and production

During development, `proxy.conf.json` forwards `/api` and `/health` requests to the backend at `http://localhost:5000`.

For production deployments, the hosting environment must route these same paths to the backend. If the frontend and backend are hosted separately, configure the backend to allow requests from the frontend origin through CORS.

MongoDB credentials and database access must remain on the backend. Never place database connection strings or server-side secrets in the Angular application.

### API endpoints

The frontend uses the following backend routes:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/movies` | Retrieve paginated movies and apply search and filtering criteria. |
| GET | `/api/movies/:id` | Retrieve a movie by ID. |
| GET | `/api/movies/genres` | Retrieve available movie genres. |
| GET | `/api/comments` | Retrieve paginated comments for a movie. |
| POST | `/api/comments` | Submit a movie comment. |
| PUT | `/api/comments/:id` | Edit the signed-in user's comment. |
| DELETE | `/api/comments/:id` | Delete the signed-in user's comment. |
| POST | `/api/users` | Register a new account. |
| POST | `/api/users/login` | Authenticate an existing account. |
| POST | `/api/users/logout` | Log out of the current account. |

Movie requests use `page` and `limit` parameters, with a default page size of 30. Comment requests use `movieId`, `page`, and `limit`, with a default page size of 20.

### Data handling

The frontend adapts the backend's MFlix movie documents into its application model. Movie information and filtering criteria are retrieved through the backend rather than maintained as a separate frontend dataset.

Additional implementation details:

- Genre options are retrieved dynamically from the backend.
- Multiple selected genres use AND filtering: movies must match every selected genre.
- Search and filtering are applied across the complete movie collection.
- Guest and authenticated users have separate watchlists, persisted in browser local storage. Watchlists do not synchronise across browsers or devices.
- Comments are publicly readable. Authenticated users can create, edit, and delete their own comments; the backend enforces ownership and authorisation.

## Application Architecture

The application is organised around route-owned features, with shared functionality separated into dedicated directories.

```text
src/app/
├── core/       App-wide API clients, services, guards, and models
├── layout/     Application shell and global navigation
├── features/   Route-owned screens and feature components
│   ├── discover/
│   ├── movies/
│   └── watchlist/
└── shared/     Reusable presentational components, pipes, and directives
```

The architecture follows a separation of responsibilities:

- **Core:** Provides application-wide services, API communication, guards, and shared models.
- **Layout:** Contains the application shell and global navigation.
- **Features:** Owns screen-specific functionality and coordinates feature components.
- **Shared:** Contains reusable presentation components, pipes, and directives.

This structure keeps feature-specific logic separate while allowing common functionality to be reused throughout the application.

## Testing and Validation

The project uses Jasmine for unit and integration testing and Playwright for browser-level end-to-end testing.

### Unit and integration tests

Run the complete test suite with:

```bash
npm test
```

Generate a coverage report with:

```bash
npm run test:coverage
```

The complete unit and integration suite enforces a minimum of 95% branch coverage.

To run only the routed integration tests with coverage:

```bash
npm run test:coverage -- --include='../tests/integration/**/*.spec.ts'
```

The 95% branch coverage threshold applies to the complete unit and integration suite. An isolated integration report may fall below this threshold while all selected tests pass.

### Browser tests

Playwright tests cover browser-level application workflows.

Install Chromium if it is not already available:

```bash
npx playwright install chromium
```

Run the browser tests:

```bash
npm run test:e2e
```

API responses for movies, comments, and accounts are stubbed in these tests, allowing frontend workflows to be tested independently of the backend and MongoDB.

### Test organisation

Tests are organised by testing scope:

| Directory | Purpose |
|---|---|
| `tests/unit/` | Jasmine unit tests. |
| `tests/integration/` | Routed application integration tests. |
| `tests/e2e/` | Playwright browser tests. |

The Jasmine suite covers discovery filtering and sorting, watchlist persistence, movie and comment loading states, comment submission, account registration, login and logout, and routed screen integration.

### Build

Generate a production build with:

```bash
npm run build
```

