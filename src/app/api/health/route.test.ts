import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const { execute, loggerError } = vi.hoisted(() => ({
  execute: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('@/libs/DB', () => ({ db: { execute } }));
vi.mock('@/libs/Logger', () => ({ logger: { error: loggerError } }));

type HealthBody = {
  status: string;
  database: string;
  uptime: number;
  timestamp: string;
};

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 with the database up when the query succeeds', async () => {
    execute.mockResolvedValueOnce(undefined);

    const response = await GET();
    const body = await response.json() as HealthBody;

    expect(response.status).toBe(200);
    expect(execute).toHaveBeenCalledOnce();
    expect(body).toEqual({
      status: 'ok',
      database: 'up',
      uptime: expect.any(Number),
      timestamp: expect.any(String),
    });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 503 with the database down when the query fails', async () => {
    execute.mockRejectedValueOnce(new Error('connect ECONNREFUSED db.internal:5432'));

    const response = await GET();
    const body = await response.json() as HealthBody;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      status: 'degraded',
      database: 'down',
      uptime: expect.any(Number),
      timestamp: expect.any(String),
    });
    expect(loggerError).toHaveBeenCalledOnce();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('never leaks error text, connection strings or hostnames in the 503 body', async () => {
    const secret = 'postgresql://user:topsecret@db.internal:5432/expensehub';
    execute.mockRejectedValueOnce(new Error(secret));

    const response = await GET();
    const raw = await response.text();
    const body = JSON.parse(raw) as HealthBody;

    expect(raw).not.toContain(secret);
    expect(raw).not.toContain('ECONNREFUSED');
    expect(Object.keys(body).sort()).toEqual(['database', 'status', 'timestamp', 'uptime']);
  });
});
