import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../src/app/app.routes';

const movies = [
  {
    _id: 'arrival',
    title: 'Arrival',
    year: 2016,
    genres: ['Drama', 'Sci-Fi'],
    imdb: { rating: 7.9 },
    runtime: 116,
    plot: 'A linguist works to communicate with visitors from another world.',
    director: 'Denis Villeneuve',
    cast: ['Amy Adams'],
  },
  {
    _id: 'moonlight',
    title: 'Moonlight',
    year: 2016,
    genres: ['Drama'],
    imdb: { rating: 7.4 },
    runtime: 111,
    plot: 'A young man finds his way through life.',
    director: 'Barry Jenkins',
    cast: ['Trevante Rhodes'],
  },
  {
    _id: 'archive',
    title: 'Archive',
    year: 2020,
    genres: ['Mystery'],
    imdb: { rating: 7.2 },
    runtime: 109,
    plot: 'A mystery in a quiet town.',
    director: 'A. Director',
    cast: ['An Actor'],
  },
];

function moviePage(data: unknown[]) {
  return {
    data,
    pagination: {
      page: 1,
      limit: 30,
      total: data.length,
      pages: data.length > 0 ? 1 : 0,
      hasNextPage: false,
      hasPrevPage: false,
    },
  };
}

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function clickButton(root: HTMLElement, selector: string, label: string): void {
  const button = Array.from(root.querySelectorAll<HTMLButtonElement>(selector)).find((candidate) =>
    candidate.textContent?.includes(label) || candidate.getAttribute('aria-label')?.includes(label),
  );
  if (!button) {
    throw new Error(`Could not find button containing "${label}"`);
  }
  button.click();
}

describe('Application routes', () => {
  let harness: RouterTestingHarness;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    }).compileComponents();

    harness = await RouterTestingHarness.create();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    window.localStorage.clear();
  });

  async function navigateToDiscover(
    path: string,
    initialMovies: unknown[] = [],
    genres: string[] = [],
  ): Promise<void> {
    await harness.navigateByUrl(path);
    httpTesting.expectOne('/api/movies/genres').flush({ genres });
    httpTesting
      .expectOne((request) => request.url === '/api/movies')
      .flush(moviePage(initialMovies));
    harness.fixture.detectChanges();
  }

  it('renders the discover page inside the application shell', async () => {
    await navigateToDiscover('/');

    expect(harness.fixture.nativeElement.textContent).toContain('Find your nextfavorite film');
    expect(
      harness.fixture.nativeElement.querySelector('[aria-label="Main navigation"]'),
    ).toBeTruthy();
  });

  it('loads the movie detail route inside the application shell', async () => {
    await harness.navigateByUrl('/movies/movie-123');

    expect(harness.fixture.nativeElement.textContent).toContain(
      'Movie details are ready for implementation.',
    );
    httpTesting.expectNone('/api/movies');
  });

  it('loads the watchlist route inside the application shell', async () => {
    await harness.navigateByUrl('/watchlist');

    expect(harness.fixture.nativeElement.textContent).toContain(
      'Your watchlist is ready for implementation.',
    );
    httpTesting.expectNone('/api/movies');
  });

  it('renders a not found page for unknown routes and returns to discover', async () => {
    await harness.navigateByUrl('/not-a-route');
    const root = harness.fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('404 — OUT OF FRAME');
    expect(root.textContent).toContain('Page not found');
    const backLink = root.querySelector<HTMLAnchorElement>('.not-found-link');
    if (!backLink) {
      throw new Error('Could not find the return to Discover link');
    }
    expect(backLink.getAttribute('href')).toBe('/');

    backLink.click();
    await harness.fixture.whenStable();
    httpTesting.expectOne('/api/movies/genres').flush({ genres: [] });
    httpTesting.expectOne((request) => request.url === '/api/movies').flush(moviePage([]));
    harness.fixture.detectChanges();
    expect(root.textContent).toContain('Find your nextfavorite film');
  });

  it('filters, sorts, and searches movies through the routed catalog', async () => {
    await navigateToDiscover('/', movies, ['Drama', 'Mystery', 'Sci-Fi']);
    const root = harness.fixture.nativeElement as HTMLElement;

    clickButton(root, '.genre-pill', 'Drama');
    const dramaRequest = httpTesting.expectOne((request) => request.url === '/api/movies');
    expect(dramaRequest.request.params.get('genres')).toBe('Drama');
    dramaRequest.flush(moviePage(movies.slice(0, 2)));
    harness.fixture.detectChanges();
    expect(root.querySelectorAll('.movie-card').length).toBe(2);

    clickButton(root, '.genre-pill', 'Sci-Fi');
    const combinedGenreRequest = httpTesting.expectOne(
      (request) => request.url === '/api/movies',
    );
    expect(combinedGenreRequest.request.params.get('genres')).toBe('Drama,Sci-Fi');
    combinedGenreRequest.flush(moviePage([movies[0]]));
    harness.fixture.detectChanges();

    const sort = root.querySelector<HTMLSelectElement>('[aria-label="Sort films"]');
    if (!sort) {
      throw new Error('Could not find the movie sort control');
    }
    sort.value = 'imdbRating';
    sort.dispatchEvent(new Event('change', { bubbles: true }));
    harness.fixture.detectChanges();
    const sortRequest = httpTesting.expectOne((request) => request.url === '/api/movies');
    expect(sortRequest.request.params.get('sort')).toBe('imdbRating');
    sortRequest.flush(moviePage([movies[0]]));
    harness.fixture.detectChanges();

    clickButton(root, '.advanced-search-toggle', 'Advanced search');
    harness.fixture.detectChanges();
    const title = root.querySelector<HTMLInputElement>('[placeholder="Film title"]');
    if (!title) {
      throw new Error('Could not find the advanced title filter');
    }
    setInputValue(title, 'Arrival');
    const form = root.querySelector<HTMLFormElement>('.advanced-search-panel');
    if (!form) {
      throw new Error('Could not find the advanced search form');
    }
    form.requestSubmit();
    harness.fixture.detectChanges();
    const titleRequest = httpTesting.expectOne((request) => request.url === '/api/movies');
    expect(titleRequest.request.params.get('title')).toBe('Arrival');
    expect(titleRequest.request.params.get('genres')).toBe('Drama,Sci-Fi');
    titleRequest.flush(moviePage([movies[0]]));
    harness.fixture.detectChanges();
    expect(root.querySelector('.movie-title')?.textContent?.trim()).toBe('Arrival');
  });

  it('saves a film and loads it through the watchlist view', async () => {
    await navigateToDiscover('/', [movies[0]], ['Drama', 'Sci-Fi']);
    const root = harness.fixture.nativeElement as HTMLElement;

    clickButton(root, '.save-button', 'Add Arrival to watchlist');
    harness.fixture.detectChanges();
    expect(window.localStorage.getItem('mosaic.watchlist.v1.guest')).toBe('["arrival"]');

    clickButton(root, '.side-nav button', 'Watchlist');
    harness.fixture.detectChanges();
    const detailRequest = httpTesting.expectOne('/api/movies/arrival');
    detailRequest.flush(movies[0]);
    harness.fixture.detectChanges();
    expect(root.querySelector('.catalog-heading h2')?.textContent?.trim()).toBe('Your watchlist');
    expect(root.querySelector('.movie-title')?.textContent?.trim()).toBe('Arrival');

    clickButton(root, '.save-button', 'Remove Arrival from watchlist');
    harness.fixture.detectChanges();
    expect(root.querySelector('.empty-state strong')?.textContent?.trim()).toBe(
      'Your watchlist is empty',
    );
    expect(window.localStorage.getItem('mosaic.watchlist.v1.guest')).toBe('[]');
  });

  it('loads comments and posts one from the routed movie dialog when signed in', async () => {
    await navigateToDiscover('/', [movies[0]], ['Drama', 'Sci-Fi']);
    const root = harness.fixture.nativeElement as HTMLElement;

    clickButton(root, 'button[aria-label="Open login menu"]', 'Open');
    harness.fixture.detectChanges();
    const email = root.querySelector<HTMLInputElement>('[autocomplete="email"]');
    const password = root.querySelector<HTMLInputElement>('[autocomplete="current-password"]');
    const login = root.querySelector<HTMLFormElement>('.account-form');
    if (!email || !password || !login) {
      throw new Error('Could not find the login form');
    }
    setInputValue(email, 'jane@example.com');
    setInputValue(password, 'correct-password');
    login.requestSubmit();
    httpTesting.expectOne('/api/users/login').flush({
      token: 'test-token',
      user: { id: 'user-1', name: 'Jane Doe', email: 'jane@example.com' },
    });
    harness.fixture.detectChanges();

    clickButton(root, '.poster-button', 'View Arrival');

    httpTesting
      .expectOne(
        (request) =>
          request.url === '/api/comments' &&
          request.params.get('movieId') === 'arrival' &&
          request.params.get('userId') === null,
      )
      .flush({ data: [{ _id: 'comment-1', name: 'Alex', text: 'A lovely film.' }] });
    httpTesting
      .expectOne(
        (request) =>
          request.url === '/api/comments' && request.params.get('userId') === 'user-1',
      )
      .flush({ comments: [] });
    harness.fixture.detectChanges();
    expect(root.textContent).toContain('A lovely film.');

    const comment = root.querySelector<HTMLTextAreaElement>('[aria-label="Your comment"]');
    const form = root.querySelector<HTMLFormElement>('.comment-form');
    if (!comment || !form) {
      throw new Error('Could not find the movie comment form');
    }
    setInputValue(comment, 'The ending stayed with me.');
    form.requestSubmit();
    harness.fixture.detectChanges();

    const post = httpTesting.expectOne(
      (request) => request.url === '/api/comments' && request.method === 'POST',
    );
    expect(post.request.headers.get('Authorization')).toBe('Bearer test-token');
    expect(post.request.body).toEqual({
      movie_id: 'arrival',
      text: 'The ending stayed with me.',
    });
    post.flush({
      comment: { _id: 'comment-2', name: 'Morgan', text: 'The ending stayed with me.' },
    });
    harness.fixture.detectChanges();
    expect(root.textContent).toContain('The ending stayed with me.');
  });

  it('registers, handles failed login, and logs in and out through the routed app', async () => {
    await navigateToDiscover('/');
    const root = harness.fixture.nativeElement as HTMLElement;
    clickButton(root, 'button[aria-label="Open login menu"]', 'Open');
    harness.fixture.detectChanges();
    clickButton(root, '.account-switch', 'Create one');
    harness.fixture.detectChanges();

    const username = root.querySelector<HTMLInputElement>('[autocomplete="username"]');
    const email = root.querySelector<HTMLInputElement>('[autocomplete="email"]');
    const passwords = root.querySelectorAll<HTMLInputElement>(
      '[autocomplete="new-password"]',
    );
    const registration = root.querySelector<HTMLFormElement>('.account-form');
    if (!username || !email || passwords.length !== 2 || !registration) {
      throw new Error('Could not find the registration form');
    }
    setInputValue(username, 'Jane Doe');
    setInputValue(email, 'jane@example.com');
    setInputValue(passwords[0], 'correct-password');
    setInputValue(passwords[1], 'different-password');
    registration.requestSubmit();
    harness.fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'Passwords do not match.',
    );
    httpTesting.expectNone('/api/users');

    setInputValue(passwords[1], 'correct-password');
    registration.requestSubmit();
    const registerRequest = httpTesting.expectOne('/api/users');
    expect(registerRequest.request.body).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'correct-password',
    });
    registerRequest.flush(
      { message: 'User created successfully' },
      { status: 201, statusText: 'Created' },
    );
    harness.fixture.detectChanges();
    expect(root.textContent).toContain('Account created successfully. Please log in.');

    const login = root.querySelector<HTMLFormElement>('.account-form');
    const loginPassword = root.querySelector<HTMLInputElement>(
      '[autocomplete="current-password"]',
    );
    if (!login || !loginPassword) {
      throw new Error('Could not find the login form');
    }
    setInputValue(loginPassword, 'wrong-password');
    login.requestSubmit();
    httpTesting.expectOne('/api/users/login').flush(
      { error: 'Unauthorized' },
      { status: 401, statusText: 'Unauthorized' },
    );
    harness.fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'Invalid username or password.',
    );

    setInputValue(loginPassword, 'correct-password');
    login.requestSubmit();
    httpTesting.expectOne('/api/users/login').flush({
      token: 'test-token',
      user: { id: 'user-1', name: 'Jane Doe', email: 'jane@example.com' },
    });
    harness.fixture.detectChanges();
    expect(root.querySelector('button[aria-label="Account menu for Jane Doe"]')).toBeTruthy();

    clickButton(root, 'button[aria-label="Account menu for Jane Doe"]', 'Jane Doe');
    harness.fixture.detectChanges();
    clickButton(root, '.account-action', 'Log out');
    httpTesting.expectOne('/api/users/logout').flush({ message: 'Logged out successfully' });
    harness.fixture.detectChanges();
    expect(window.localStorage.getItem('mosaic.auth.v1')).toBeNull();
    expect(root.querySelector('button[aria-label="Open login menu"]')).toBeTruthy();
  });

  it('shows a movie request error and recovers when the user retries', async () => {
    await harness.navigateByUrl('/');
    httpTesting.expectOne('/api/movies/genres').flush({ genres: [] });
    httpTesting.expectOne((request) => request.url === '/api/movies').flush(
      { error: 'Unavailable' },
      { status: 503, statusText: 'Unavailable' },
    );
    harness.fixture.detectChanges();

    const root = harness.fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Request failed (503).');
    clickButton(root, '.sort-button', 'Try again');
    const retry = httpTesting.expectOne((request) => request.url === '/api/movies');
    retry.flush(moviePage([movies[0]]));
    harness.fixture.detectChanges();
    expect(root.querySelector('.movie-title')?.textContent?.trim()).toBe('Arrival');
  });
});
