import { expect, test, type Page } from '@playwright/test';

async function mockApi(page: Page): Promise<void> {
  await page.route('**/api/movies**', (route) => {
    const requestUrl = new URL(route.request().url());
    const params = requestUrl.searchParams;
    if (requestUrl.pathname === '/api/movies/moonlight') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          _id: 'moonlight',
          title: 'Moonlight',
          year: 2016,
          genres: ['Drama'],
          imdb: { rating: 7.4 },
          runtime: 111,
          plot: 'A young man finds his way through life.',
          director: 'Barry Jenkins',
          cast: ['Trevante Rhodes'],
          posterUrl: '',
        }),
      });
    }
    const selectedGenres = params.get('genres')?.split(',') ?? [];
    const pageNumber = Number(params.get('page') ?? '1');
    const search = params.get('search')?.toLowerCase() ?? '';
    const title = params.get('title')?.toLowerCase() ?? '';
    let movies = selectedGenres.includes('Sci-Fi')
      ? [
          {
            _id: 'backend-only-sci-fi',
            title: selectedGenres.includes('Drama')
              ? 'Backend-only drama science fiction'
              : 'Backend-only science fiction',
            year: 2023,
            released: '2023-07-01T00:00:00.000Z',
            genres: selectedGenres.includes('Drama') ? ['Drama', 'Sci-Fi'] : ['Sci-Fi'],
            imdb: { rating: 7.8 },
            runtime: 110,
            plot: 'A new result returned by the genre search.',
            director: 'A. Director',
            cast: ['An Actor'],
            posterUrl: '',
          },
        ]
      : [
          {
            _id: 'arrival',
            title: 'Arrival',
            year: 2016,
            released: '2016-09-01T00:00:00.000Z',
            genres: ['Drama', 'Sci-Fi'],
            imdb: { rating: 7.9 },
            runtime: 116,
            fullplot: 'A linguist works to communicate with visitors from another world.',
            director: 'Denis Villeneuve',
            cast: ['Amy Adams'],
            posterUrl: '',
          },
          {
            _id: 'moonlight',
            title: 'Moonlight',
            year: 2016,
            released: '2016-02-01T00:00:00.000Z',
            genres: ['Drama'],
            imdb: { rating: 7.4 },
            runtime: 111,
            plot: 'A young man finds his way through life.',
            director: 'Barry Jenkins',
            cast: ['Trevante Rhodes'],
            posterUrl: '',
          },
        ];

    if (search) {
      movies = movies.filter((movie) =>
        [movie.title, movie.director].some((value) => value.toLowerCase().includes(search)),
      );
    }
    if (title) {
      movies = movies.filter((movie) => movie.title.toLowerCase().includes(title));
    } else if (!search && pageNumber === 2 && selectedGenres.length === 0) {
      movies = [
        {
          _id: 'page-two',
          title: 'The Second Page',
          year: 2022,
          released: '2022-01-01T00:00:00.000Z',
          genres: ['Adventure'],
          imdb: { rating: 7.1 },
          runtime: 108,
          plot: 'A title from the second page.',
          director: 'A. Director',
          cast: ['An Actor'],
          posterUrl: '',
        },
      ];
    }

    const total = search || title || selectedGenres.length > 0 ? movies.length : 12000;
    const pages = Math.ceil(total / 30);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: movies,
        pagination: {
          page: pageNumber,
          limit: 30,
          total,
          pages,
          hasNextPage: pageNumber < pages,
          hasPrevPage: pageNumber > 1,
        },
      }),
    });
  });
  await page.route('**/api/movies/genres', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ genres: ['Drama', 'Sci-Fi'] }),
    }),
  );
  await page.route('**/api/comments*', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          comment: {
            _id: 'comment-2',
            name: 'Morgan',
            text: 'The ending stayed with me.',
          },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [{ _id: 'comment-1', name: 'Alex', text: 'A lovely film.' }],
      }),
    });
  });
  await page.route('**/api/users/login', (route) => {
    const { password } = route.request().postDataJSON() as { password: string };
    if (password === 'wrong-password') {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized' }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        token: 'test-jwt',
        user: { id: 'user-1', name: 'Jane Doe', email: 'jane@example.com' },
      }),
    });
  });
  await page.route('**/api/users/logout', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Logged out successfully' }),
    }),
  );
  await page.route('**/api/users', (route) =>
    route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'User created successfully' }),
    }),
  );
}

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

test('loads and searches saved films in the watchlist', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'mosaic.watchlist.v1.guest',
      JSON.stringify(['arrival', 'moonlight']),
    );
  });
  await page.route('**/api/movies/*', (route) => {
    const movieId = new URL(route.request().url()).pathname.split('/').pop();
    const movie = movieId === 'arrival'
      ? {
          _id: 'arrival',
          title: 'Arrival',
          year: 2016,
          genres: ['Drama', 'Sci-Fi'],
          imdb: { rating: 7.9 },
          runtime: 116,
          plot: 'A linguist works to communicate with visitors from another world.',
          directors: ['Denis Villeneuve'],
          cast: ['Amy Adams'],
          posterUrl: '',
        }
      : {
          _id: 'moonlight',
          title: 'Moonlight',
          year: 2016,
          genres: ['Drama'],
          imdb: { rating: 7.4 },
          runtime: 111,
          plot: 'A young man finds his way through life.',
          director: 'Barry Jenkins',
          cast: ['Trevante Rhodes'],
          posterUrl: '',
        };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(movie),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Watchlist 2' }).click();

  await expect(page.getByRole('button', { name: 'View Arrival' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Moonlight' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search movies' }).fill('Villeneuve');

  await expect(page.getByRole('button', { name: 'View Arrival' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Moonlight' })).toHaveCount(0);
  await expect(page.locator('.catalog-heading h2')).toHaveText('Your watchlist');
});

test('keeps sorting controls compact and genre search icon correctly sized', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Arrival' })).toBeVisible();

  const genreIcon = await page.locator('.genre-search > svg').boundingBox();
  expect(genreIcon?.width).toBe(14);
  expect(genreIcon?.height).toBe(14);

  const controlGroup = page.locator('.catalog-control-actions');
  const controlGroupBox = await controlGroup.boundingBox();
  const directionBox = await page.getByLabel('Sort direction').boundingBox();
  expect(controlGroupBox?.height).toBeLessThanOrEqual(40);
  expect(controlGroupBox?.width).toBeLessThan(500);
  expect(directionBox?.width).toBeGreaterThan(100);

  await page.setViewportSize({ width: 375, height: 812 });
  const mobileControls = await controlGroup.boundingBox();
  expect(mobileControls).toBeTruthy();
  expect(mobileControls!.x + mobileControls!.width).toBeLessThanOrEqual(375);
  expect(await page.getByLabel('Sort direction').isVisible()).toBe(true);
});

test('defaults to top-rated films and shows release dates when sorting by release', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Sort films')).toHaveValue('imdbRating');

  const firstSubtitle = page.locator('.movie-card').first().locator('.movie-subline');
  await expect(firstSubtitle).toContainText('2016');
  await expect(firstSubtitle).toContainText('Drama · Sci-Fi');
  await expect(firstSubtitle).not.toContainText('RT');

  await page.getByLabel('Sort films').selectOption('released');
  await expect(firstSubtitle).toContainText('Sep 1, 2016');
  await expect(firstSubtitle).toContainText('Drama · Sci-Fi');
  await expect(firstSubtitle).not.toContainText('RT');
});

test('discovers films, filters, saves, and opens movie details', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Find your next favorite film/ })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Arrival' })).toBeVisible();
  await expect(page.locator('.result-count')).toHaveText('12000 FILMS');
  await expect(page.getByRole('navigation', { name: 'Movie pages' })).toContainText('Page 1 of 400');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The Second Page' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Movie pages' })).toContainText('Page 2 of 400');
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Arrival' })).toBeVisible();

  const genrePills = page.locator('.genre-pills');
  await genrePills.getByRole('button', { name: 'Sci-Fi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Backend-only science fiction' })).toBeVisible();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await genrePills.getByRole('button', { name: 'All films', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Arrival' })).toBeVisible();

  await genrePills.getByRole('button', { name: 'Drama', exact: true }).click();
  await expect(page.locator('.movie-card')).toHaveCount(2);
  await genrePills.getByRole('button', { name: 'Sci-Fi', exact: true }).click();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Backend-only drama science fiction' })).toBeVisible();
  await genrePills.getByRole('button', { name: 'All films', exact: true }).click();
  await expect(page.locator('.movie-card')).toHaveCount(2);

  await page.getByRole('searchbox', { name: 'Search genres' }).fill('sci');
  await expect(page.getByRole('navigation', { name: 'Browse by genre' }).getByRole('button'))
    .toHaveCount(2);
  await expect(
    page.getByRole('navigation', { name: 'Browse by genre' }).getByRole('button', { name: 'Sci-Fi' }),
  ).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search genres' }).fill('');

  await page.getByRole('button', { name: 'Advanced search' }).click();
  await page.getByPlaceholder('Film title').fill('Arrival');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('heading', { name: 'Arrival' })).toBeVisible();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await expect(page.locator('.result-count')).toHaveText('1 FILMS');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.movie-card')).toHaveCount(2);
  await expect(page.locator('.result-count')).toHaveText('12000 FILMS');

  await page.getByRole('searchbox', { name: 'Search movies' }).fill('Moonlight');
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Moonlight', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add Moonlight to watchlist' }).click();
  await page.getByRole('button', { name: 'Watchlist 1' }).click();
  await expect(page.locator('.movie-card')).toHaveCount(1);

  await page.getByRole('button', { name: 'Moonlight', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Moonlight' })).toBeVisible();
  await expect(page.getByText('A lovely film.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('posts a comment on a film', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open login menu' }).click();
  const login = page.locator('.account-form');
  await login.locator('[autocomplete="email"]').fill('jane@example.com');
  await login.locator('[autocomplete="current-password"]').fill('correct-password');
  await login.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: 'Account menu for Jane Doe' })).toBeVisible();

  await page.getByRole('button', { name: 'View Arrival' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('A lovely film.')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Your comment' }).fill('The ending stayed with me.');
  await dialog.getByRole('button', { name: 'Post comment' }).click();
  await expect(dialog.getByText('The ending stayed with me.')).toBeVisible();
});

test('filters movie comments by author', async ({ page }) => {
  await page.route('**/api/comments*', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        comments: [
          { _id: 'comment-alex', name: 'Alex', text: 'A lovely film.' },
          { _id: 'comment-morgan', name: 'Morgan', text: 'The ending stayed with me.' },
        ],
        pagination: {
          page: 1,
          limit: 20,
          total: 2,
          pages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'View Arrival' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.comment-item')).toHaveCount(2);
  await dialog.getByRole('searchbox', { name: 'Search comments by user' }).fill('Morgan');
  await expect(dialog.locator('.comment-item')).toHaveCount(1);
  await expect(dialog.locator('.comment-item')).toContainText('Morgan');
  await expect(dialog.locator('.comment-item')).not.toContainText('Alex');
});

test('validates advanced ranges and sends selected sort and filters to the backend', async ({ page }) => {
  const movieRequests: URL[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/movies') {
      movieRequests.push(url);
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Advanced search' }).click();

  await page.getByRole('spinbutton', { name: 'Release year from' }).fill('2025');
  await page.getByRole('spinbutton', { name: 'Release year to' }).fill('2000');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Minimum year must be no greater than maximum year.',
  );
  expect(movieRequests).toHaveLength(1);

  await page.getByRole('spinbutton', { name: 'Release year from' }).fill('2000');
  await page.getByRole('spinbutton', { name: 'Release year to' }).fill('2025');
  await page.getByPlaceholder('Film title').fill('Arrival');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.locator('.result-count')).toHaveText('1 FILMS');
  await expect.poll(() => movieRequests.length).toBe(2);
  expect(movieRequests[1].searchParams.get('title')).toBe('Arrival');
  expect(movieRequests[1].searchParams.get('yearMin')).toBe('2000');
  expect(movieRequests[1].searchParams.get('yearMax')).toBe('2025');

  await page.getByRole('combobox', { name: 'Sort films' }).selectOption('imdbRating');
  await expect.poll(() => movieRequests.length).toBe(3);
  expect(movieRequests[2].searchParams.get('sort')).toBe('imdbRating');
  await page.getByRole('combobox', { name: 'Sort direction' }).selectOption('asc');
  await expect.poll(() => movieRequests.length).toBe(4);
  expect(movieRequests[3].searchParams.get('order')).toBe('asc');
});

test('shows a movie service error and recovers when the user retries', async ({ page }) => {
  let listRequests = 0;
  await page.route('**/api/movies*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/api/movies') {
      await route.fallback();
      return;
    }
    listRequests += 1;
    if (listRequests === 1) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unavailable' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            _id: 'recovered-movie',
            title: 'Recovered Movie',
            year: 2024,
            genres: ['Drama'],
            imdb: { rating: 7.5 },
          },
        ],
        pagination: {
          page: 1,
          limit: 30,
          total: 1,
          pages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    });
  });
  await page.goto('/');

  await expect(page.locator('.empty-state strong')).toHaveText('Could not load films');
  await expect(page.getByText('Request failed (503).')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Recovered Movie' })).toBeVisible();
  await expect(page.locator('.result-count')).toHaveText('1 FILMS');
});

test('registers, signs in, and signs out', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open login menu' }).click();
  await page.getByRole('button', { name: /Create one/ }).click();

  const registration = page.locator('.account-form');
  await registration.locator('[autocomplete="username"]').fill('Jane Doe');
  await registration.locator('[autocomplete="email"]').fill('jane@example.com');
  const passwords = registration.locator('[autocomplete="new-password"]');
  await passwords.nth(0).fill('correct-password');
  await passwords.nth(1).fill('different-password');
  await registration.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText('Passwords do not match.');

  await passwords.nth(1).fill('correct-password');
  await registration.getByRole('button', { name: 'Create account' }).click();
  await expect(
    page.getByRole('status').getByText('Account created successfully. Please log in.'),
  ).toBeVisible();

  const login = page.locator('.account-form');
  await login.locator('[autocomplete="email"]').fill('jane@example.com');
  await login.locator('[autocomplete="current-password"]').fill('wrong-password');
  await login.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid username or password.');

  await login.locator('[autocomplete="current-password"]').fill('correct-password');
  await login.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: 'Account menu for Jane Doe' })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu for Jane Doe' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Open login menu' })).toBeVisible();
});

test('isolates guest, first-user, and second-user watchlists across sign-in changes', async ({ page }) => {
  const accountMovies = [
    {
      _id: 'arrival',
      title: 'Arrival',
      year: 2016,
      genres: ['Drama', 'Sci-Fi'],
      imdb: { rating: 7.9 },
      runtime: 116,
      fullplot: 'A linguist works to communicate with visitors from another world.',
      directors: ['Denis Villeneuve'],
      cast: ['Amy Adams'],
      posterUrl: '',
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
      posterUrl: '',
    },
    {
      _id: 'after-orchard',
      title: 'After the Orchard',
      year: 2024,
      genres: ['Drama'],
      imdb: { rating: 7.2 },
      runtime: 102,
      plot: 'A family returns to their hometown.',
      director: 'Theo Martin',
      cast: ['Ari Lane'],
      posterUrl: '',
    },
  ];
  await page.addInitScript(() => window.localStorage.clear());
  await page.route('**/api/movies**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/movies/genres') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ genres: ['Drama', 'Sci-Fi'] }),
      });
    }
    if (url.pathname === '/api/movies') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: accountMovies,
          pagination: {
            page: 1,
            limit: 30,
            total: accountMovies.length,
            pages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      });
    }
    const movieId = url.pathname.split('/').pop();
    const movie = accountMovies.find((entry) => entry._id === movieId);
    return route.fulfill({
      status: movie ? 200 : 404,
      contentType: 'application/json',
      body: JSON.stringify(movie ?? { error: 'Movie not found' }),
    });
  });
  await page.route('**/api/users/login', (route) => {
    const { email } = route.request().postDataJSON() as { email: string };
    const account = email === 'jane@example.com'
      ? { id: 'user-1', name: 'Jane Doe', email }
      : email === 'alex@example.com'
        ? { id: 'user-2', name: 'Alex Lee', email }
        : null;
    return route.fulfill({
      status: account ? 200 : 401,
      contentType: 'application/json',
      body: JSON.stringify(account
        ? { token: `token-${account.id}`, user: account }
        : { error: 'Invalid credentials.' }),
    });
  });

  async function logIn(email: string, name: string): Promise<void> {
    if ((await page.locator('.account-dropdown').count()) === 0) {
      await page.getByRole('button', { name: /Open login menu|Account menu for/ }).click();
    }
    const form = page.locator('.account-form');
    await expect(form).toBeVisible();
    await form.locator('[autocomplete="email"]').fill(email);
    await form.locator('[autocomplete="current-password"]').fill('correct-password');
    await form
      .getByRole('button', { name: 'Log in' })
      .evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.getByRole('button', { name: `Account menu for ${name}` })).toBeVisible();
  }

  async function expectOnlySavedMovie(title: string, excludedTitles: string[]): Promise<void> {
    await expect(page.getByRole('button', { name: `View ${title}` })).toBeVisible();
    for (const excludedTitle of excludedTitles) {
      await expect(page.getByRole('button', { name: `View ${excludedTitle}` })).toHaveCount(0);
    }
  }

  await page.goto('/');
  await page.getByRole('button', { name: 'Add Arrival to watchlist' }).click();
  await page.getByRole('button', { name: 'Watchlist 1' }).click();
  await expectOnlySavedMovie('Arrival', ['Moonlight', 'After the Orchard']);

  await logIn('jane@example.com', 'Jane Doe');
  await expect(page.locator('.empty-state strong')).toHaveText('Your watchlist is empty');
  await page.getByRole('link', { name: 'Discover' }).click();
  await page.getByRole('button', { name: 'Add Moonlight to watchlist' }).click();
  await page.getByRole('button', { name: 'Watchlist 1' }).click();
  await expectOnlySavedMovie('Moonlight', ['Arrival', 'After the Orchard']);

  await page.getByRole('button', { name: 'Account menu for Jane Doe' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expectOnlySavedMovie('Arrival', ['Moonlight', 'After the Orchard']);

  await logIn('alex@example.com', 'Alex Lee');
  await expect(page.locator('.empty-state strong')).toHaveText('Your watchlist is empty');
  await page.getByRole('link', { name: 'Discover' }).click();
  await page.getByRole('button', { name: 'Add After the Orchard to watchlist' }).click();
  await page.getByRole('button', { name: 'Watchlist 1' }).click();
  await expectOnlySavedMovie('After the Orchard', ['Arrival', 'Moonlight']);

  await page.getByRole('button', { name: 'Account menu for Alex Lee' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expectOnlySavedMovie('Arrival', ['Moonlight', 'After the Orchard']);

  await logIn('jane@example.com', 'Jane Doe');
  await expectOnlySavedMovie('Moonlight', ['Arrival', 'After the Orchard']);
  await page.getByRole('button', { name: 'Account menu for Jane Doe' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await logIn('alex@example.com', 'Alex Lee');
  await expectOnlySavedMovie('After the Orchard', ['Arrival', 'Moonlight']);
  const storedWatchlists = await page.evaluate(() => ({
    guest: JSON.parse(window.localStorage.getItem('mosaic.watchlist.v1.guest') ?? 'null'),
    firstUser: JSON.parse(window.localStorage.getItem('mosaic.watchlist.v1.user.user-1') ?? 'null'),
    secondUser: JSON.parse(window.localStorage.getItem('mosaic.watchlist.v1.user.user-2') ?? 'null'),
  }));
  expect(storedWatchlists).toEqual({
    guest: ['arrival'],
    firstUser: ['moonlight'],
    secondUser: ['after-orchard'],
  });
});
