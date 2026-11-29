import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, expand, forkJoin, map, of, reduce, type Observable, type Subscription } from 'rxjs';
import {
  AuthApi,
  sessionExpiredEventName,
  sessionExpiredMessage,
  SessionExpiredError,
  type AuthSession,
} from '../../../../core/auth-api';

interface Movie {
  id: string;
  title: string;
  commentCount: number | null;
  year: number;
  genres: string[];
  rating: number;
  runtime: number;
  plot: string;
  plotForFiltering: string;
  director: string;
  directors: string[];
  cast: string[];
  rated: string;
  type: string;
  metacritic: number | null;
  tomatoes: {
    viewerMeter: number | null;
    viewerRating: number | null;
    viewerNumReviews: number | null;
    criticMeter: number | null;
    criticRating: number | null;
    criticNumReviews: number | null;
  };
  released: string;
  posterUrl: string;
}

interface MovieComment {
  id: string;
  name: string;
  text: string;
  date: string;
}

interface MoviePagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

interface MoviePage {
  movies: Movie[];
  pagination: MoviePagination;
}

type AdvancedSearchField =
  | 'title'
  | 'plot'
  | 'directors'
  | 'cast'
  | 'rated'
  | 'type'
  | 'yearMin'
  | 'yearMax'
  | 'runtimeMin'
  | 'runtimeMax'
  | 'imdbRatingMin'
  | 'imdbRatingMax'
  | 'metacriticMin'
  | 'metacriticMax'
  | 'tomatoesMeterMin'
  | 'tomatoesMeterMax'
  | 'tomatoesRatingMin'
  | 'tomatoesRatingMax';

type AdvancedSearchDraft = Record<AdvancedSearchField, string>;

interface AdvancedSearchFilters {
  title?: string;
  plot?: string;
  directors?: string;
  cast?: string;
  rated?: string;
  type?: string;
  yearMin?: number;
  yearMax?: number;
  runtimeMin?: number;
  runtimeMax?: number;
  imdbRatingMin?: number;
  imdbRatingMax?: number;
  metacriticMin?: number;
  metacriticMax?: number;
  tomatoesMeterMin?: number;
  tomatoesMeterMax?: number;
  tomatoesRatingMin?: number;
  tomatoesRatingMax?: number;
  sort?:
    | 'title'
    | 'year'
    | 'runtime'
    | 'released'
    | 'metacritic'
    | 'imdbRating'
    | 'tomatoesMeter'
    | 'tomatoesRating';
  order?: 'asc' | 'desc';
}

type MovieSort = NonNullable<AdvancedSearchFilters['sort']>;

const allFilmsGenre = 'All films';
const moviesPerPage = 30;
const commentsPerPage = 20;
const ownedCommentsPerPage = 100;
const emptyAdvancedSearch: AdvancedSearchDraft = {
  title: '',
  plot: '',
  directors: '',
  cast: '',
  rated: '',
  type: '',
  yearMin: '',
  yearMax: '',
  runtimeMin: '',
  runtimeMax: '',
  imdbRatingMin: '',
  imdbRatingMax: '',
  metacriticMin: '',
  metacriticMax: '',
  tomatoesMeterMin: '',
  tomatoesMeterMax: '',
  tomatoesRatingMin: '',
  tomatoesRatingMax: '',
};
const movieSortOptions = [
  { value: 'year', label: 'Year of release' },
  { value: 'imdbRating', label: 'Top rated' },
  { value: 'title', label: 'Title' },
  { value: 'runtime', label: 'Runtime' },
  { value: 'released', label: 'Release date' },
  { value: 'metacritic', label: 'Metacritic score' },
  { value: 'tomatoesMeter', label: 'Rotten Tomatoes audience score' },
  { value: 'tomatoesRating', label: 'Rotten Tomatoes audience rating' },
] as const;
const movieSortOrderLabels: Record<MovieSort, { asc: string; desc: string }> = {
  title: { asc: 'A-Z', desc: 'Z-A' },
  year: { asc: 'Oldest year first', desc: 'Newest year first' },
  released: { asc: 'Oldest release first', desc: 'Newest release first' },
  runtime: { asc: 'Shortest first', desc: 'Longest first' },
  imdbRating: { asc: 'Lowest rated first', desc: 'Highest rated first' },
  metacritic: { asc: 'Lowest score first', desc: 'Highest score first' },
  tomatoesMeter: { asc: 'Lowest score first', desc: 'Highest score first' },
  tomatoesRating: { asc: 'Lowest rating first', desc: 'Highest rating first' },
};
const emptyPagination: MoviePagination = {
  page: 1,
  limit: moviesPerPage,
  total: 0,
  pages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};
const emptyCommentPagination: MoviePagination = {
  page: 1,
  limit: commentsPerPage,
  total: 0,
  pages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};
const watchlistStorageKey = 'mosaic.watchlist.v1';
const authStorageKey = 'mosaic.auth.v1';

function getWatchlistStorageKey(userId: string | null): string {
  return userId
    ? `${watchlistStorageKey}.user.${encodeURIComponent(userId)}`
    : `${watchlistStorageKey}.guest`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => asString(item)).filter(Boolean);
  }

  return typeof value === 'string'
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function asOptionalNumber(value: unknown): number | null {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    value === '' ||
    (typeof value === 'string' && !value.trim())
  ) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeMovie(value: unknown, index: number): Movie {
  const movie = asRecord(value);
  const imdb = asRecord(movie['imdb']);
  const tomatoes = asRecord(movie['tomatoes']);
  const tomatoesViewer = asRecord(tomatoes['viewer']);
  const tomatoesCritic = asRecord(tomatoes['critic']);
  const directors = asStringArray(movie['directors'] ?? movie['director']);
  const metacritic = Number(movie['metacritic']);

  return {
    id: asString(movie['_id'] ?? movie['id'], `movie-${index}`),
    title: asString(movie['title'], 'Untitled film'),
    commentCount: asOptionalNumber(movie['num_mflix_comments']),
    year: Number(movie['year']) || 0,
    genres: asStringArray(movie['genres'] ?? movie['genre']),
    rating: Number(imdb['rating'] ?? movie['rating'] ?? movie['vote_average']) || 0,
    runtime: Number(movie['runtime']) || 0,
    plot: asString(movie['fullplot'] ?? movie['plot'] ?? movie['overview']),
    plotForFiltering: asString(movie['plot']),
    director: asString(movie['director'] ?? directors[0]),
    directors,
    cast: asStringArray(movie['cast'] ?? movie['actors']),
    rated: asString(movie['rated']),
    type: asString(movie['type']),
    metacritic:
      Number.isFinite(metacritic) && movie['metacritic'] !== null && movie['metacritic'] !== undefined
        ? metacritic
        : null,
    tomatoes: {
      viewerMeter: asOptionalNumber(tomatoesViewer['meter']),
      viewerRating: asOptionalNumber(tomatoesViewer['rating']),
      viewerNumReviews: asOptionalNumber(tomatoesViewer['numReviews']),
      criticMeter: asOptionalNumber(tomatoesCritic['meter']),
      criticRating: asOptionalNumber(tomatoesCritic['rating']),
      criticNumReviews: asOptionalNumber(tomatoesCritic['numReviews']),
    },
    released: asString(movie['released']),
    posterUrl: asString(
      movie['posterUrl'] ?? movie['poster_url'] ?? movie['poster'] ?? movie['image'],
    ),
  };
}

function normalizeComment(value: unknown, index: number): MovieComment {
  const comment = asRecord(value);
  return {
    id: asString(comment['_id'] ?? comment['id'], `comment-${index}`),
    name: asString(comment['name'], 'Movie fan'),
    text: asString(comment['text'] ?? comment['comment']),
    date: asString(comment['date'] ?? comment['createdAt']),
  };
}

function unwrapMovies(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }

  const record = asRecord(payload);
  for (const key of ['movies', 'results', 'data']) {
    if (Array.isArray(record[key])) {
      return record[key];
    }
  }

  return [];
}

function normalizeMoviePage(payload: unknown, requestedPage: number): MoviePage {
  const record = asRecord(payload);
  const rawPagination = record['pagination'];

  if (rawPagination === undefined) {
    if (Array.isArray(record['data'])) {
      throw new Error('The server returned an invalid movie list response.');
    }

    const movies = unwrapMovies(payload).map(normalizeMovie);
    const pages = movies.length > 0 ? 1 : 0;
    return {
      movies,
      pagination: {
        page: requestedPage,
        limit: moviesPerPage,
        total: movies.length,
        pages,
        hasNextPage: false,
        hasPrevPage: requestedPage > 1,
      },
    };
  }

  const pagination = asRecord(rawPagination);
  if (!Array.isArray(record['data'])) {
    throw new Error('The server returned an invalid movie list response.');
  }

  const { page, limit, total, pages, hasNextPage, hasPrevPage } = pagination;
  if (
    typeof page !== 'number' ||
    typeof limit !== 'number' ||
    typeof total !== 'number' ||
    typeof pages !== 'number' ||
    !Number.isInteger(page) ||
    !Number.isInteger(limit) ||
    !Number.isInteger(total) ||
    !Number.isInteger(pages) ||
    page < 1 ||
    limit < 1 ||
    total < 0 ||
    pages < 0 ||
    typeof hasNextPage !== 'boolean' ||
    typeof hasPrevPage !== 'boolean'
  ) {
    throw new Error('The server returned invalid movie pagination data.');
  }

  return {
    movies: record['data'].map(normalizeMovie),
    pagination: { page, limit, total, pages, hasNextPage, hasPrevPage },
  };
}

function unwrapComments(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }

  const record = asRecord(payload);
  for (const key of ['comments', 'results', 'data']) {
    if (Array.isArray(record[key])) {
      return record[key];
    }
  }

  return [];
}

function normalizeCommentPagination(
  payload: unknown,
  comments: MovieComment[],
  requestedPage: number,
): MoviePagination {
  const pagination = asRecord(asRecord(payload)['pagination']);
  const limit =
    typeof pagination['limit'] === 'number' && pagination['limit'] > 0
      ? pagination['limit']
      : commentsPerPage;
  const total =
    typeof pagination['total'] === 'number' && pagination['total'] >= 0
      ? pagination['total']
      : comments.length;
  const pages =
    typeof pagination['pages'] === 'number' && pagination['pages'] >= 0
      ? pagination['pages']
      : Math.ceil(total / limit);
  const page =
    typeof pagination['page'] === 'number' && pagination['page'] > 0
      ? pagination['page']
      : requestedPage;

  return {
    page,
    limit,
    total,
    pages,
    hasNextPage:
      typeof pagination['hasNextPage'] === 'boolean'
        ? pagination['hasNextPage']
        : page < pages,
    hasPrevPage:
      typeof pagination['hasPrevPage'] === 'boolean'
        ? pagination['hasPrevPage']
        : page > 1,
  };
}

function readSavedMovieIds(userId: string | null): string[] {
  try {
    const stored =
      window.localStorage.getItem(getWatchlistStorageKey(userId)) ??
      (userId === null ? window.localStorage.getItem(watchlistStorageKey) : null);
    if (!stored) {
      return [];
    }

    const savedIds: unknown = JSON.parse(stored);
    return Array.isArray(savedIds)
      ? savedIds.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function isAuthSession(value: unknown): value is AuthSession {
  const session = asRecord(value);
  const user = asRecord(session['user']);
  return (
    typeof session['token'] === 'string' &&
    session['token'].length > 0 &&
    typeof user['id'] === 'string' &&
    typeof user['name'] === 'string' &&
    typeof user['email'] === 'string'
  );
}

function readSavedAuthSession(): AuthSession | null {
  try {
    const stored = window.localStorage.getItem(authStorageKey);
    if (!stored) {
      return null;
    }

    const session: unknown = JSON.parse(stored);
    return isAuthSession(session) ? session : null;
  } catch {
    return null;
  }
}

function matchesText(value: string, filter: string): boolean {
  return value.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
}

function filterWatchlistMovies(
  movies: Movie[],
  search: string,
  genres: string[],
  filters: AdvancedSearchFilters,
): Movie[] {
  const searchTerm = search.trim();
  return movies.filter((movie) => {
    const searchableFields = [movie.title, ...movie.directors, ...movie.genres];
    if (searchTerm && !searchableFields.some((value) => matchesText(value, searchTerm))) {
      return false;
    }
    if (!genres.every((genre) => movie.genres.includes(genre))) {
      return false;
    }
    if (filters.title && !matchesText(movie.title, filters.title)) {
      return false;
    }
    if (filters.plot && !matchesText(movie.plotForFiltering, filters.plot)) {
      return false;
    }
    if (filters.directors && !movie.directors.includes(filters.directors)) {
      return false;
    }
    if (filters.cast && !movie.cast.includes(filters.cast)) {
      return false;
    }
    if (filters.rated && movie.rated !== filters.rated) {
      return false;
    }
    if (filters.type && movie.type !== filters.type) {
      return false;
    }

    const rangeFilters = [
      [movie.year, filters.yearMin, filters.yearMax],
      [movie.runtime, filters.runtimeMin, filters.runtimeMax],
      [movie.rating, filters.imdbRatingMin, filters.imdbRatingMax],
      [movie.metacritic, filters.metacriticMin, filters.metacriticMax],
      [movie.tomatoes.viewerMeter, filters.tomatoesMeterMin, filters.tomatoesMeterMax],
      [movie.tomatoes.viewerRating, filters.tomatoesRatingMin, filters.tomatoesRatingMax],
    ] as const;
    return rangeFilters.every(([value, minimum, maximum]) => {
      if (minimum === undefined && maximum === undefined) {
        return true;
      }
      return (
        value !== null &&
        (minimum === undefined || value >= minimum) &&
        (maximum === undefined || value <= maximum)
      );
    });
  });
}

function getMovieSortValue(
  movie: Movie,
  sort: NonNullable<AdvancedSearchFilters['sort']>,
): number | string | null {
  switch (sort) {
    case 'title':
      return movie.title.toLocaleLowerCase();
    case 'runtime':
      return movie.runtime;
    case 'metacritic':
      return movie.metacritic;
    case 'released': {
      const releaseDate = Date.parse(movie.released);
      return Number.isFinite(releaseDate) ? releaseDate : null;
    }
    case 'imdbRating':
      return movie.rating;
    case 'tomatoesMeter':
      return movie.tomatoes.viewerMeter;
    case 'tomatoesRating':
      return movie.tomatoes.viewerRating;
    case 'year':
    default:
      return movie.year;
  }
}

function sortWatchlistMovies(
  movies: Movie[],
  filters: AdvancedSearchFilters,
  sortByRating: boolean,
): Movie[] {
  const sort = filters.sort ?? (sortByRating ? 'imdbRating' : 'year');
  const direction = filters.sort ? filters.order ?? 'desc' : 'desc';
  return [...movies].sort((first, second) => {
    const firstValue = getMovieSortValue(first, sort);
    const secondValue = getMovieSortValue(second, sort);
    if (firstValue === null || secondValue === null) {
      if (firstValue === secondValue) {
        return 0;
      }
      return firstValue === null ? 1 : -1;
    }
    const comparison =
      typeof firstValue === 'string' && typeof secondValue === 'string'
        ? firstValue.localeCompare(secondValue)
        : Number(firstValue) - Number(secondValue);
    return direction === 'asc' ? comparison : -comparison;
  });
}

@Component({
  host: {
    '(document:keydown.escape)': 'closeOverlays()',
    '(document:click)': 'closeAccountMenuOnOutside($event)',
  },
  selector: 'app-discover-page',
  templateUrl: './discover-page.html',
})
export class DiscoverPage {
  private readonly http = inject(HttpClient);
  private readonly authApi = inject(AuthApi);
  private readonly elementRef = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly authSession = signal<AuthSession | null>(readSavedAuthSession());
  private readonly savedMovieIds = signal(
    readSavedMovieIds(this.authSession()?.user.id ?? null),
  );
  private readonly watchlistMovieCache = new Map<string, Movie>();
  private readonly commentsSearchCache = new Map<string, MovieComment[]>();
  private readonly failedPosterUrls = signal(new Set<string>());
  private commentsRequest?: Subscription;
  private moviesRequest?: Subscription;
  private searchTimeout?: number;
  private commentAuthorSearchTimeout?: number;

  protected readonly genres = signal<string[]>([]);
  protected readonly movieSortOptions = movieSortOptions;
  protected readonly visibleGenres = computed(() => {
    const searchTerm = this.genreSearch().trim().toLocaleLowerCase();
    return this.genres().filter((genre) => genre.toLocaleLowerCase().includes(searchTerm));
  });
  protected readonly genreOptions = computed(() => [allFilmsGenre, ...this.genres()]);
  protected readonly movies = signal<Movie[]>([]);
  protected readonly pagination = signal(emptyPagination);
  protected readonly currentPage = signal(1);
  protected readonly isLoading = signal(true);
  protected readonly loadError = signal('');
  protected readonly search = signal('');
  protected readonly genreSearch = signal('');
  protected readonly genresError = signal('');
  protected readonly activeGenres = signal<string[]>([]);
  protected readonly sortByRating = signal(true);
  protected readonly advancedSearchOpen = signal(false);
  protected readonly advancedSearchDraft = signal(emptyAdvancedSearch);
  protected readonly advancedFilters = signal<AdvancedSearchFilters>({});
  protected readonly advancedSearchError = signal('');
  protected readonly hasAdvancedFilters = computed(() =>
    Object.keys(this.advancedFilters()).some((key) => key !== 'sort' && key !== 'order'),
  );
  protected readonly selectedSort = computed(
    () => this.advancedFilters().sort ?? (this.sortByRating() ? 'imdbRating' : 'year'),
  );
  protected readonly selectedSortOrder = computed(
    () => this.advancedFilters().order ?? 'desc',
  );
  protected readonly selectedSortOrderLabels = computed(
    () => movieSortOrderLabels[this.selectedSort()],
  );
  protected readonly showWatchlist = signal(false);
  protected readonly selectedMovie = signal<Movie | null>(null);
  protected readonly comments = signal<MovieComment[]>([]);
  protected readonly commentPagination = signal(emptyCommentPagination);
  protected readonly commentPage = signal(1);
  protected readonly commentAuthorSearch = signal('');
  protected readonly activeCommentAuthorFilter = signal('');
  protected readonly ownedCommentIds = signal(new Set<string>());
  protected readonly commentsLoading = signal(false);
  protected readonly commentLoading = signal(false);
  protected readonly deletingCommentId = signal('');
  protected readonly editingCommentId = signal('');
  protected readonly editingCommentText = signal('');
  protected readonly savingCommentId = signal('');
  protected readonly commentPendingDeletion = signal<MovieComment | null>(null);
  protected readonly commentText = signal('');
  protected readonly commentError = signal('');
  protected readonly commentLoadError = signal('');
  protected readonly accountMenuOpen = signal(false);
  protected readonly authView = signal<'login' | 'register'>('login');
  protected readonly authEmail = signal('');
  protected readonly authUsername = signal('');
  protected readonly authPassword = signal('');
  protected readonly confirmPassword = signal('');
  protected readonly authError = signal('');
  protected readonly sessionExpiredNotice = signal('');
  protected readonly authSuccessMessage = signal('');
  protected readonly authLoading = signal(false);
  protected readonly savedCount = computed(() => this.savedMovieIds().length);
  protected readonly featuredMovie = computed(() => this.movies()[0] ?? null);
  protected readonly filteredMovies = computed(() => {
    return this.movies();
  });

  constructor() {
    const handleSessionExpired = () => this.handleSessionExpired();
    window.addEventListener(sessionExpiredEventName, handleSessionExpired);
    this.destroyRef.onDestroy(() =>
      window.removeEventListener(sessionExpiredEventName, handleSessionExpired),
    );
    this.destroyRef.onDestroy(() => {
      if (this.searchTimeout !== undefined) {
        window.clearTimeout(this.searchTimeout);
      }
      this.clearCommentAuthorSearchTimeout();
    });
    effect(() => {
      try {
        const userId = this.authSession()?.user.id ?? null;
        window.localStorage.setItem(
          getWatchlistStorageKey(userId),
          JSON.stringify(this.savedMovieIds()),
        );
      } catch {
        return;
      }
    });
    this.loadGenres();
    this.loadMovies();
  }

  private loadGenres(): void {
    this.http
      .get<unknown>('/api/movies/genres')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (payload) => {
          const values = asRecord(payload)['genres'];
          if (
            !Array.isArray(values) ||
            !values.every((genre: unknown): genre is string => typeof genre === 'string')
          ) {
            this.genresError.set('The server returned an invalid genres response.');
            return;
          }

          this.genres.set(
            [...new Set(values.map((genre: string) => genre.trim()).filter(Boolean))].sort(
              (first, second) => first.localeCompare(second),
            ),
          );
          this.genresError.set('');
        },
        error: (error: unknown) => {
          this.genresError.set(
            error instanceof HttpErrorResponse
              ? `Could not load genres: Request failed (${error.status}).`
              : 'Could not load genres.',
          );
        },
      });
  }

  protected loadMovies(): void {
    if (this.searchTimeout !== undefined) {
      window.clearTimeout(this.searchTimeout);
      this.searchTimeout = undefined;
    }
    this.moviesRequest?.unsubscribe();
    this.isLoading.set(true);
    this.loadError.set('');
    this.movies.set([]);

    if (this.showWatchlist()) {
      this.loadWatchlist();
      return;
    }

    const selectedGenres = this.activeGenres();
    const page = this.currentPage();
    this.moviesRequest = this.http
      .get<unknown>('/api/movies', {
        params: {
          page: String(page),
          limit: String(moviesPerPage),
          sort: this.selectedSort(),
          order: this.selectedSortOrder(),
          ...(this.search().trim() ? { search: this.search().trim() } : {}),
          ...(selectedGenres.length > 0 ? { genres: selectedGenres.join(',') } : {}),
          ...this.advancedQueryParams(),
        },
      })
      .pipe(
        map((payload) => normalizeMoviePage(payload, page)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.movies.set(result.movies);
          this.pagination.set(result.pagination);
          this.currentPage.set(result.pagination.page);
        },
        error: (error: unknown) => {
          this.isLoading.set(false);
          this.loadError.set(
            error instanceof HttpErrorResponse
              ? `Request failed (${error.status}).`
              : error instanceof Error
                ? error.message
                : 'Could not load films.',
          );
        },
        complete: () => this.isLoading.set(false),
      });
  }

  private loadWatchlist(): void {
    const savedIds = this.savedMovieIds();
    const missingIds = savedIds.filter((id) => !this.watchlistMovieCache.has(id));
    const requests = missingIds.map((id) =>
      this.http
        .get<unknown>(`/api/movies/${encodeURIComponent(id)}`)
        .pipe(map((payload) => [id, normalizeMovie(payload, 0)] as const)),
    );
    const loadedMovies$ =
      requests.length > 0
        ? forkJoin(requests)
        : of([] as readonly (readonly [string, Movie])[]);

    this.moviesRequest = loadedMovies$
      .pipe(
        map((loadedMovies) => {
          loadedMovies.forEach(([id, movie]) => this.watchlistMovieCache.set(id, movie));
          const movies = savedIds
            .map((id) => this.watchlistMovieCache.get(id))
            .filter((movie): movie is Movie => movie !== undefined);
          const filteredMovies = sortWatchlistMovies(
            filterWatchlistMovies(
              movies,
              this.search(),
              this.activeGenres(),
              this.advancedFilters(),
            ),
            this.advancedFilters(),
            this.sortByRating(),
          );
          const pages = Math.ceil(filteredMovies.length / moviesPerPage);
          const page = Math.min(this.currentPage(), Math.max(pages, 1));
          this.currentPage.set(page);
          this.pagination.set({
            page,
            limit: moviesPerPage,
            total: filteredMovies.length,
            pages,
            hasNextPage: page < pages,
            hasPrevPage: page > 1,
          });
          return filteredMovies.slice((page - 1) * moviesPerPage, page * moviesPerPage);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (movies) => this.movies.set(movies),
        error: (error: unknown) => {
          this.isLoading.set(false);
          this.loadError.set(
            error instanceof HttpErrorResponse
              ? `Request failed (${error.status}).`
              : error instanceof Error
                ? error.message
                : 'Could not load films.',
          );
        },
        complete: () => this.isLoading.set(false),
      });
  }

  protected setSearch(value: string): void {
    this.search.set(value);
    if (this.searchTimeout !== undefined) {
      window.clearTimeout(this.searchTimeout);
    }
    this.searchTimeout = window.setTimeout(() => {
      this.searchTimeout = undefined;
      this.currentPage.set(1);
      this.loadMovies();
    }, 300);
  }

  protected onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.setSearch(event.target.value);
    }
  }

  protected showDiscover(): void {
    this.showWatchlist.set(false);
    this.currentPage.set(1);
    this.loadMovies();
  }

  private advancedQueryParams(): Record<string, string> {
    const filters = this.advancedFilters();
    const params: Record<string, string> = {};
    for (const field of ['title', 'plot', 'directors', 'cast', 'rated', 'type'] as const) {
      const value = filters[field]?.trim();
      if (value) {
        params[field] = value;
      }
    }
    for (const field of [
      'yearMin',
      'yearMax',
      'runtimeMin',
      'runtimeMax',
      'imdbRatingMin',
      'imdbRatingMax',
      'metacriticMin',
      'metacriticMax',
      'tomatoesMeterMin',
      'tomatoesMeterMax',
      'tomatoesRatingMin',
      'tomatoesRatingMax',
    ] as const) {
      const value = filters[field];
      if (value !== undefined) {
        params[field] = String(value);
      }
    }
    return params;
  }

  protected updateAdvancedSearchField(field: AdvancedSearchField, value: string): void {
    this.advancedSearchDraft.update((draft) => ({ ...draft, [field]: value }));
    this.advancedSearchError.set('');
  }

  protected onAdvancedSearchInput(field: AdvancedSearchField, event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.updateAdvancedSearchField(field, event.target.value);
    }
  }

  protected submitAdvancedSearch(event: Event): void {
    event.preventDefault();
    const draft = this.advancedSearchDraft();
    const ranges = [
      ['yearMin', 'yearMax', 'Minimum year must be no greater than maximum year.'],
      ['runtimeMin', 'runtimeMax', 'Minimum runtime must be no greater than maximum runtime.'],
      [
        'imdbRatingMin',
        'imdbRatingMax',
        'Minimum IMDb rating must be no greater than maximum rating.',
      ],
      [
        'metacriticMin',
        'metacriticMax',
        'Minimum Metacritic score must be no greater than maximum score.',
      ],
      [
        'tomatoesMeterMin',
        'tomatoesMeterMax',
        'Minimum Rotten Tomatoes audience score must be no greater than maximum score.',
      ],
      [
        'tomatoesRatingMin',
        'tomatoesRatingMax',
        'Minimum Rotten Tomatoes audience rating must be no greater than maximum rating.',
      ],
    ] as const;
    for (const [minimumField, maximumField, message] of ranges) {
      const minimum = draft[minimumField];
      const maximum = draft[maximumField];
      if (minimum && maximum && Number(minimum) > Number(maximum)) {
        this.advancedSearchError.set(message);
        return;
      }
    }

    const filters: AdvancedSearchFilters = {
      sort: this.selectedSort(),
      order: this.selectedSortOrder(),
    };
    for (const field of ['title', 'plot', 'directors', 'cast', 'rated', 'type'] as const) {
      const value = draft[field].trim();
      if (value) {
        filters[field] = value;
      }
    }
    for (const field of [
      'yearMin',
      'yearMax',
      'runtimeMin',
      'runtimeMax',
      'imdbRatingMin',
      'imdbRatingMax',
      'metacriticMin',
      'metacriticMax',
      'tomatoesMeterMin',
      'tomatoesMeterMax',
      'tomatoesRatingMin',
      'tomatoesRatingMax',
    ] as const) {
      const value = draft[field];
      if (value !== '') {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) {
          this.advancedSearchError.set('Enter valid numbers for the range filters.');
          return;
        }
        filters[field] = numericValue;
      }
    }

    this.advancedSearchError.set('');
    this.advancedFilters.set(filters);
    this.currentPage.set(1);
    this.loadMovies();
  }

  protected clearAdvancedSearch(): void {
    this.advancedSearchDraft.set({ ...emptyAdvancedSearch });
    this.advancedSearchError.set('');
    this.advancedFilters.update((filters) => ({
      sort: filters.sort,
      order: filters.order,
    }));
    this.currentPage.set(1);
    this.loadMovies();
  }

  protected updateMovieSort(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }
    const value = event.target.value;
    const option = movieSortOptions.find((sortOption) => sortOption.value === value);
    if (!option) {
      return;
    }
    const sort = option.value;
    this.sortByRating.set(sort === 'imdbRating');
    this.advancedFilters.update((filters) => ({ ...filters, sort }));
    this.currentPage.set(1);
    this.loadMovies();
  }

  protected updateSortOrder(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }
    const value = event.target.value;
    if (value !== 'asc' && value !== 'desc') {
      return;
    }
    this.advancedFilters.update((filters) => ({ ...filters, order: value }));
    this.currentPage.set(1);
    this.loadMovies();
  }

  protected onGenreSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.genreSearch.set(event.target.value);
    }
  }

  protected toggleGenre(genre: string): void {
    if (genre === allFilmsGenre) {
      this.activeGenres.set([]);
    } else {
      this.activeGenres.update((selected) =>
        selected.includes(genre)
          ? selected.filter((selectedGenre) => selectedGenre !== genre)
          : [...selected, genre],
      );
    }
    this.currentPage.set(1);
    this.loadMovies();
  }

  protected goToPage(page: number): void {
    const pagination = this.pagination();
    if (this.isLoading() || page < 1 || page > pagination.pages) {
      return;
    }
    if (this.searchTimeout !== undefined) {
      window.clearTimeout(this.searchTimeout);
      this.searchTimeout = undefined;
      page = 1;
    }
    this.currentPage.set(page);
    this.loadMovies();
  }

  protected isGenreSelected(genre: string): boolean {
    return genre === allFilmsGenre
      ? this.activeGenres().length === 0
      : this.activeGenres().includes(genre);
  }

  protected toggleWatchlist(): void {
    this.showWatchlist.update((visible) => !visible);
    this.currentPage.set(1);
    this.loadMovies();
  }

  protected toggleSaved(movieId: string): void {
    this.savedMovieIds.update((savedIds) =>
      savedIds.includes(movieId) ? savedIds.filter((id) => id !== movieId) : [...savedIds, movieId],
    );
    if (this.showWatchlist()) {
      this.currentPage.set(1);
      this.loadMovies();
    }
  }

  protected openMovie(movie: Movie): void {
    this.clearCommentAuthorSearchTimeout();
    this.commentsSearchCache.delete(movie.id);
    this.selectedMovie.set(movie);
    this.commentError.set('');
    this.commentLoading.set(false);
    this.deletingCommentId.set('');
    this.savingCommentId.set('');
    this.commentPage.set(1);
    this.commentAuthorSearch.set('');
    this.activeCommentAuthorFilter.set('');
    this.commentPagination.set(emptyCommentPagination);
    this.editingCommentId.set('');
    this.editingCommentText.set('');
    this.commentPendingDeletion.set(null);
    this.loadComments(movie, 1);
  }

  private loadOwnedCommentIds(movieId: string, userId: string): Observable<Set<string>> {
    const requestPage = (page: number) =>
      this.http.get<unknown>('/api/comments', {
        params: {
          movieId,
          userId,
          page: String(page),
          limit: String(ownedCommentsPerPage),
        },
      });

    return requestPage(1).pipe(
      expand((payload) => {
        const pagination = asRecord(asRecord(payload)['pagination']);
        if (pagination['hasNextPage'] !== true) {
          return EMPTY;
        }
        if (typeof pagination['page'] !== 'number' || !Number.isInteger(pagination['page'])) {
          throw new Error('The server returned invalid comment pagination data.');
        }
        return requestPage(pagination['page'] + 1);
      }),
      reduce((ownedIds, payload) => {
        unwrapComments(payload)
          .map(normalizeComment)
          .forEach((comment) => ownedIds.add(comment.id));
        return ownedIds;
      }, new Set<string>()),
    );
  }

  private loadAllComments(movieId: string): Observable<MovieComment[]> {
    const requestPage = (page: number) =>
      this.http.get<unknown>('/api/comments', {
        params: {
          movieId,
          page: String(page),
          limit: String(ownedCommentsPerPage),
        },
      });

    return requestPage(1).pipe(
      expand((payload) => {
        const pagination = asRecord(asRecord(payload)['pagination']);
        if (pagination['hasNextPage'] !== true) {
          return EMPTY;
        }
        if (typeof pagination['page'] !== 'number' || !Number.isInteger(pagination['page'])) {
          throw new Error('The server returned invalid comment pagination data.');
        }
        return requestPage(pagination['page'] + 1);
      }),
      reduce(
        (allComments, payload) => [
          ...allComments,
          ...unwrapComments(payload).map(normalizeComment),
        ],
        [] as MovieComment[],
      ),
    );
  }

  private loadCommentSearchPage(
    movieId: string,
    authorFilter: string,
    page: number,
  ): Observable<{ comments: MovieComment[]; pagination: MoviePagination }> {
    const cachedComments = this.commentsSearchCache.get(movieId);
    const allComments$ = cachedComments
      ? of(cachedComments)
      : this.loadAllComments(movieId).pipe(
        map((comments) => {
          this.commentsSearchCache.set(movieId, comments);
          return comments;
        }),
      );

    return allComments$.pipe(
      map((allComments) => {
        const searchTerm = authorFilter.toLocaleLowerCase();
        const filteredComments = allComments.filter((comment) =>
          comment.name.toLocaleLowerCase().includes(searchTerm),
        );
        const total = filteredComments.length;
        const pages = Math.ceil(total / commentsPerPage);
        const currentPage = Math.min(page, Math.max(pages, 1));

        return {
          comments: filteredComments.slice(
            (currentPage - 1) * commentsPerPage,
            currentPage * commentsPerPage,
          ),
          pagination: {
            page: currentPage,
            limit: commentsPerPage,
            total,
            pages,
            hasNextPage: currentPage < pages,
            hasPrevPage: currentPage > 1,
          },
        };
      }),
    );
  }

  private loadComments(
    movie: Movie,
    page: number,
    authorFilter = this.activeCommentAuthorFilter(),
  ): void {
    this.commentsRequest?.unsubscribe();
    this.commentPage.set(page);
    this.comments.set([]);
    this.ownedCommentIds.set(new Set());
    this.commentLoadError.set('');
    this.commentsLoading.set(true);
    const session = this.authSession();
    const comments$ = authorFilter
      ? this.loadCommentSearchPage(movie.id, authorFilter, page)
      : this.http.get<unknown>('/api/comments', {
        params: {
          movieId: movie.id,
          page: String(page),
          limit: String(commentsPerPage),
        },
      }).pipe(
        map((payload) => {
          const comments = unwrapComments(payload).map(normalizeComment);
          return {
            comments,
            pagination: normalizeCommentPagination(payload, comments, page),
          };
        }),
      );
    this.commentsRequest = forkJoin({
      result: comments$,
      ownedIds: session
        ? this.loadOwnedCommentIds(movie.id, session.user.id)
        : of(new Set<string>()),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ result, ownedIds }) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.comments.set(result.comments);
            this.ownedCommentIds.set(ownedIds);
            this.commentPagination.set(result.pagination);
          }
        },
        error: (error: unknown) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentLoadError.set(
              error instanceof HttpErrorResponse
                ? `Request failed (${error.status}).`
                : error instanceof Error
                  ? error.message
                  : 'Could not load comments.',
            );
            this.commentsLoading.set(false);
          }
        },
        complete: () => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentsLoading.set(false);
          }
        },
      });
  }

  protected changeCommentPage(page: number): void {
    const movie = this.selectedMovie();
    if (
      !movie ||
      this.commentsLoading() ||
      page < 1 ||
      page > this.commentPagination().pages
    ) {
      return;
    }
    this.editingCommentId.set('');
    this.editingCommentText.set('');
    this.commentPendingDeletion.set(null);
    this.loadComments(movie, page);
  }

  protected submitComment(event: SubmitEvent): void {
    event.preventDefault();
    const movie = this.selectedMovie();
    const session = this.authSession();
    const text = this.commentText().trim();
    if (!movie || !session || !text || this.commentLoading()) {
      return;
    }

    this.commentLoading.set(true);
    this.commentError.set('');
    this.http
      .post<unknown>('/api/comments', {
        movie_id: movie.id,
        text,
      }, {
        headers: { Authorization: `Bearer ${session.token}` },
      })
      .pipe(
        map((payload) => {
          const record = asRecord(payload);
          return normalizeComment(record['comment'] ?? record, Date.now());
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (comment) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentsSearchCache.delete(movie.id);
            const total = this.commentPagination().total + 1;
            const pages = Math.ceil(total / commentsPerPage);
            this.movies.update((current) =>
              current.map((item) =>
                item.id === movie.id
                  ? { ...item, commentCount: (item.commentCount ?? total - 1) + 1 }
                  : item,
              ),
            );
            const authorFilter = this.activeCommentAuthorFilter().toLocaleLowerCase();
            if (
              authorFilter &&
              !comment.name.toLocaleLowerCase().includes(authorFilter)
            ) {
              this.commentAuthorSearch.set('');
              this.activeCommentAuthorFilter.set('');
              this.commentText.set('');
              this.loadComments(movie, 1, '');
              return;
            }
            this.commentPagination.update((current) => ({
              ...current,
              page: 1,
              total,
              pages,
              hasNextPage: pages > 1,
              hasPrevPage: false,
            }));
            this.ownedCommentIds.update((current) => new Set(current).add(comment.id));
            this.commentText.set('');
            if (this.commentPage() === 1) {
              this.comments.update((current) => [comment, ...current].slice(0, commentsPerPage));
            } else {
              this.loadComments(movie, 1);
            }
          }
        },
        error: (error: unknown) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentError.set(
              error instanceof SessionExpiredError
                ? sessionExpiredMessage
                : error instanceof HttpErrorResponse
                  ? asString(asRecord(error.error)['error'], `Request failed (${error.status}).`)
                  : 'Could not post your comment.',
            );
            this.commentLoading.set(false);
          }
        },
        complete: () => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentLoading.set(false);
          }
        },
      });
  }

  protected startEditingComment(comment: MovieComment): void {
    if (!this.ownedCommentIds().has(comment.id)) {
      return;
    }
    this.editingCommentId.set(comment.id);
    this.editingCommentText.set(comment.text);
    this.commentError.set('');
  }

  protected cancelEditingComment(): void {
    this.editingCommentId.set('');
    this.editingCommentText.set('');
  }

  protected onEditingCommentTextInput(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) {
      this.editingCommentText.set(event.target.value);
    }
  }

  protected saveComment(event: SubmitEvent, commentId: string): void {
    event.preventDefault();
    const session = this.authSession();
    const movie = this.selectedMovie();
    const text = this.editingCommentText().trim();
    if (
      !session ||
      !movie ||
      !this.ownedCommentIds().has(commentId) ||
      !text ||
      this.savingCommentId() ||
      this.deletingCommentId()
    ) {
      return;
    }

    this.savingCommentId.set(commentId);
    this.commentError.set('');
    this.http
      .put<unknown>(
        `/api/comments/${encodeURIComponent(commentId)}`,
        { text },
        { headers: { Authorization: `Bearer ${session.token}` } },
      )
      .pipe(
        map((payload) => {
          const record = asRecord(payload);
          return normalizeComment(record['comment'] ?? record, Date.now());
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentsSearchCache.delete(movie.id);
            this.comments.update((current) =>
              current.map((comment) =>
                comment.id === commentId ? { ...comment, ...updated, id: comment.id } : comment,
              ),
            );
            this.cancelEditingComment();
          }
        },
        error: (error: unknown) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentError.set(
              error instanceof SessionExpiredError
                ? sessionExpiredMessage
                : error instanceof HttpErrorResponse
                  ? asString(asRecord(error.error)['error'], `Request failed (${error.status}).`)
                  : 'Could not edit your comment.',
            );
          }
          if (this.savingCommentId() === commentId) {
            this.savingCommentId.set('');
          }
        },
        complete: () => {
          if (this.savingCommentId() === commentId) {
            this.savingCommentId.set('');
          }
        },
      });
  }

  protected requestCommentDeletion(comment: MovieComment): void {
    if (this.authSession() && this.ownedCommentIds().has(comment.id)) {
      this.commentPendingDeletion.set(comment);
    }
  }

  protected closeCommentConfirmation(event?: MouseEvent): void {
    if (!event || event.target === event.currentTarget) {
      this.commentPendingDeletion.set(null);
    }
  }

  protected confirmCommentDeletion(): void {
    const comment = this.commentPendingDeletion();
    if (!comment) {
      return;
    }
    this.commentPendingDeletion.set(null);
    this.removeComment(comment.id);
  }

  private removeComment(commentId: string): void {
    const session = this.authSession();
    const movie = this.selectedMovie();
    if (
      !session ||
      !movie ||
      !this.ownedCommentIds().has(commentId) ||
      this.deletingCommentId() ||
      this.savingCommentId()
    ) {
      return;
    }

    this.deletingCommentId.set(commentId);
    this.commentError.set('');
    const page = this.commentPage();
    this.http
      .delete<unknown>(`/api/comments/${encodeURIComponent(commentId)}`, {
        headers: { Authorization: `Bearer ${session.token}` },
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (this.selectedMovie()?.id !== movie.id) {
            return;
          }
          this.commentsSearchCache.delete(movie.id);
          const total = Math.max(0, this.commentPagination().total - 1);
          const pages = Math.ceil(total / commentsPerPage);
          this.movies.update((current) =>
            current.map((item) =>
              item.id === movie.id
                ? {
                    ...item,
                    commentCount: Math.max(
                      0,
                      (item.commentCount ?? this.commentPagination().total) - 1,
                    ),
                  }
                : item,
            ),
          );
          this.ownedCommentIds.update((current) => {
            const next = new Set(current);
            next.delete(commentId);
            return next;
          });
          if (this.comments().length === 1 && page > 1) {
            this.loadComments(movie, page - 1);
          } else {
            this.comments.update((current) =>
              current.filter((comment) => comment.id !== commentId),
            );
            this.commentPagination.update((current) => ({
              ...current,
              total,
              pages,
              hasNextPage: page < pages,
              hasPrevPage: page > 1,
            }));
          }
        },
        error: (error: unknown) => {
          if (this.selectedMovie()?.id === movie.id) {
            this.commentError.set(
              error instanceof SessionExpiredError
                ? sessionExpiredMessage
                : error instanceof HttpErrorResponse
                  ? asString(asRecord(error.error)['error'], `Request failed (${error.status}).`)
                  : 'Could not delete your comment.',
            );
          }
          if (this.deletingCommentId() === commentId) {
            this.deletingCommentId.set('');
          }
        },
        complete: () => {
          if (this.deletingCommentId() === commentId) {
            this.deletingCommentId.set('');
          }
        },
      });
  }

  protected onCommentTextInput(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) {
      this.commentText.set(event.target.value);
    }
  }

  protected onCommentAuthorSearchInput(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    this.commentAuthorSearch.set(event.target.value);
    this.clearCommentAuthorSearchTimeout();
    this.commentAuthorSearchTimeout = window.setTimeout(() => {
      this.commentAuthorSearchTimeout = undefined;
      const authorFilter = this.commentAuthorSearch().trim();
      this.activeCommentAuthorFilter.set(authorFilter);
      this.commentPage.set(1);
      this.commentPendingDeletion.set(null);
      this.cancelEditingComment();
      const movie = this.selectedMovie();
      if (movie) {
        this.loadComments(movie, 1, authorFilter);
      }
    }, 300);
  }

  private clearCommentAuthorSearchTimeout(): void {
    if (this.commentAuthorSearchTimeout !== undefined) {
      window.clearTimeout(this.commentAuthorSearchTimeout);
      this.commentAuthorSearchTimeout = undefined;
    }
  }

  protected commentDate(date: string): string {
    if (!date) {
      return 'Just now';
    }
    const timestamp = new Date(date);
    return Number.isNaN(timestamp.getTime()) ? 'Just now' : timestamp.toLocaleDateString();
  }

  protected formatReleaseDate(released: string): string {
    const date = new Date(released);
    if (!released || Number.isNaN(date.getTime())) {
      return '';
    }
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }

  protected closeMovie(): void {
    this.clearCommentAuthorSearchTimeout();
    this.commentsRequest?.unsubscribe();
    this.commentPendingDeletion.set(null);
    this.cancelEditingComment();
    this.selectedMovie.set(null);
  }

  protected closeOverlays(): void {
    if (this.commentPendingDeletion()) {
      this.commentPendingDeletion.set(null);
      return;
    }
    this.closeMovie();
    this.accountMenuOpen.set(false);
    this.sessionExpiredNotice.set('');
  }

  protected closeOnBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeMovie();
    }
  }

  protected isSaved(movieId: string): boolean {
    return this.savedMovieIds().includes(movieId);
  }

  protected isPosterUnavailable(posterUrl: string): boolean {
    return this.failedPosterUrls().has(posterUrl);
  }

  protected onPosterError(event: Event): void {
    if (!(event.target instanceof HTMLImageElement)) {
      return;
    }
    const posterUrl = event.target.getAttribute('src');
    if (posterUrl) {
      this.failedPosterUrls.update((failedUrls) => new Set(failedUrls).add(posterUrl));
    }
  }

  protected featuredBackground(movie: Movie): string {
    const image = movie.posterUrl ? `, url("${movie.posterUrl}")` : '';
    return `linear-gradient(90deg, rgba(18, 33, 29, .98) 0%, rgba(18, 33, 29, .88) 39%, rgba(18, 33, 29, .08) 100%)${image}`;
  }

  protected detailBackground(movie: Movie): string {
    return movie.posterUrl
      ? `linear-gradient(0deg, rgba(18, 25, 23, .97), rgba(18, 25, 23, .1)), url("${movie.posterUrl}")`
      : 'linear-gradient(0deg, rgba(18, 25, 23, .97), rgba(18, 25, 23, .1))';
  }

  protected toggleAccountMenu(): void {
    if (this.sessionExpiredNotice()) {
      this.sessionExpiredNotice.set('');
      this.accountMenuOpen.set(false);
    } else {
      this.accountMenuOpen.update((open) => !open);
    }
    this.authError.set('');
  }

  protected closeAccountMenuOnOutside(event: MouseEvent): void {
    if (
      event.target instanceof Node &&
      !this.elementRef.nativeElement.querySelector('.account-menu')?.contains(event.target)
    ) {
      this.accountMenuOpen.set(false);
      this.sessionExpiredNotice.set('');
    }
  }

  protected onAuthInput(
    event: Event,
    field: 'email' | 'username' | 'password' | 'confirmPassword',
  ): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }

    const value = event.target.value;
    if (field === 'email') {
      this.authEmail.set(value);
    } else if (field === 'username') {
      this.authUsername.set(value);
    } else if (field === 'password') {
      this.authPassword.set(value);
    } else {
      this.confirmPassword.set(value);
    }
  }

  protected switchAuthView(view: 'login' | 'register'): void {
    this.sessionExpiredNotice.set('');
    this.authView.set(view);
    this.authError.set('');
    this.authSuccessMessage.set('');
    this.authUsername.set('');
    this.authPassword.set('');
    this.confirmPassword.set('');
  }

  protected submitLogin(event: SubmitEvent): void {
    event.preventDefault();
    this.authLoading.set(true);
    this.authError.set('');
    this.authSuccessMessage.set('');
    this.authApi
      .login(this.authEmail().trim(), this.authPassword())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (session) => {
          this.savedMovieIds.set(readSavedMovieIds(session.user.id));
          this.authSession.set(session);
          this.sessionExpiredNotice.set('');
          const movie = this.selectedMovie();
          if (movie) {
            this.loadComments(movie, this.commentPage());
          }
          if (this.showWatchlist()) {
            this.currentPage.set(1);
            this.loadMovies();
          }
          this.authPassword.set('');
          this.confirmPassword.set('');
          this.accountMenuOpen.set(false);
          try {
            window.localStorage.setItem(authStorageKey, JSON.stringify(session));
          } catch {
            this.authError.set('You are signed in, but this browser could not save your session.');
            this.accountMenuOpen.set(true);
          }
        },
        error: (error: unknown) => {
          this.authError.set(error instanceof Error ? error.message : 'Could not sign in.');
          this.authLoading.set(false);
        },
        complete: () => this.authLoading.set(false),
      });
  }

  protected submitRegistration(event: SubmitEvent): void {
    event.preventDefault();
    this.authError.set('');
    this.authSuccessMessage.set('');
    const username = this.authUsername().trim();
    if (username.length < 4 || username.length > 25) {
      this.authError.set('Username must be between 4 and 25 characters.');
      return;
    }
    if (this.authPassword() !== this.confirmPassword()) {
      this.authError.set('Passwords do not match.');
      return;
    }

    this.authLoading.set(true);
    this.authApi
      .register(username, this.authEmail().trim(), this.authPassword())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.switchAuthView('login');
          this.authSuccessMessage.set('Account created successfully. Please log in.');
        },
        error: (error: unknown) => {
          this.authError.set(
            error instanceof Error ? error.message : 'Could not create your account.',
          );
          this.authLoading.set(false);
        },
        complete: () => this.authLoading.set(false),
      });
  }

  protected submitLogout(): void {
    const session = this.authSession();
    if (!session || this.authLoading()) {
      return;
    }

    this.authLoading.set(true);
    this.authError.set('');
    this.authApi
      .logout(session.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (error: unknown) => {
          this.finishLogout(
            `Signed out here, but the server could not end the session: ${
              error instanceof Error ? error.message : 'Request failed.'
            }`,
          );
        },
        complete: () => this.finishLogout(''),
      });
  }

  private finishLogout(message: string): void {
    this.savedMovieIds.set(readSavedMovieIds(null));
    this.authSession.set(null);
    this.ownedCommentIds.set(new Set());
    this.cancelEditingComment();
    this.commentPendingDeletion.set(null);
    const movie = this.selectedMovie();
    if (movie) {
      this.loadComments(movie, this.commentPage());
    }
    if (this.showWatchlist()) {
      this.currentPage.set(1);
      this.loadMovies();
    }
    try {
      window.localStorage.removeItem(authStorageKey);
    } catch {
      message = 'Signed out, but this browser could not clear the saved session.';
    }
    this.authError.set(message);
    this.authLoading.set(false);
  }

  private handleSessionExpired(): void {
    this.closeMovie();
    this.authSession.set(null);
    this.savedMovieIds.set(readSavedMovieIds(null));
    this.ownedCommentIds.set(new Set());
    this.authView.set('login');
    this.authPassword.set('');
    this.confirmPassword.set('');
    this.authSuccessMessage.set('');

    try {
      window.localStorage.removeItem(authStorageKey);
      this.sessionExpiredNotice.set(sessionExpiredMessage);
    } catch {
      this.sessionExpiredNotice.set(
        `${sessionExpiredMessage} This browser could not clear the saved session.`,
      );
    }
    this.accountMenuOpen.set(true);
  }
}
