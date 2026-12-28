import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../lib/api';
import { AuthProvider } from '../lib/auth';
import HomePage from '../app/page';

jest.mock('../components/ribbons', () => ({ Ribbons: () => null }));
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
  }),
}));

describe('Try Live Demo cold-start 503 recovery', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('retries transient 503 cold-start responses and invokes wakeup status callback before succeeding', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ message: 'Service Unavailable' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          accessToken: 'demo-jwt',
          user: {
            id: 'u-demo',
            name: 'Ratna Wijaya',
            email: 'admin@demo.procureflow.app',
            role: 'ADMIN',
            organizationId: 'org-demo',
          },
          isDemo: true,
          organization: {
            id: 'org-demo',
            name: 'PT Surya Karya Manufaktur (Demo)',
            slug: 'meridian-enterprise-demo',
            isDemo: true,
          },
          availableRoles: [],
        }),
      });
    global.fetch = fetchMock as any;

    const wakeups: number[] = [];
    const res = await api.startDemo('ADMIN', ({ attempt }) => {
      wakeups.push(attempt);
    });

    expect(res.accessToken).toBe('demo-jwt');
    expect(wakeups).toEqual([2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows waking-up status notice instead of an error while retrying 503 on LoginPage', async () => {
    let resolveSecond!: (value: any) => void;
    const secondResponse = new Promise((resolve) => {
      resolveSecond = resolve;
    });

    const fetchMock = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/setup/status')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ initialized: true, registrationEnabled: true }),
        });
      }
      if (url.includes('/api/demo/start')) {
        if (
          fetchMock.mock.calls.filter(([u]) =>
            String(u).includes('/api/demo/start'),
          ).length === 1
        ) {
          return Promise.resolve({
            ok: false,
            status: 503,
            json: async () => ({ message: 'Starting container' }),
          });
        }
        return secondResponse;
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({}),
      });
    });
    global.fetch = fetchMock as any;

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <HomePage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    const user = userEvent.setup();
    const demoBtn = await screen.findByRole('button', {
      name: /explore demo/i,
    });
    await user.click(demoBtn);

    await waitFor(
      () => {
        expect(
          screen.getByText(/Starting demo environment/i),
        ).toBeInTheDocument();
        expect(screen.getByText(/Waking up demo server/i)).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(
      screen.queryByText(/Demo sandbox unavailable/i),
    ).not.toBeInTheDocument();

    resolveSecond({
      ok: true,
      status: 201,
      json: async () => ({
        accessToken: 'demo-jwt',
        user: {
          id: 'u-demo',
          name: 'Ratna Wijaya',
          email: 'admin@demo.procureflow.app',
          role: 'ADMIN',
          organizationId: 'org-demo',
        },
        isDemo: true,
        organization: {
          id: 'org-demo',
          name: 'PT Surya Karya Manufaktur (Demo)',
          slug: 'meridian-enterprise-demo',
          isDemo: true,
        },
        availableRoles: [],
      }),
    });

    await waitFor(
      () => {
        expect(mockReplace).toHaveBeenCalledWith('/dashboard');
      },
      { timeout: 4000 },
    );
  });
});
