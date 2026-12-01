/**
 * An ALB target group or uptime monitor can only see that a container is
 * running; this probe also proves the app can reach its database and serve
 * requests, so a dead pool cannot be mistaken for a healthy deploy.
 */
import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/libs/DB';
import { logger } from '@/libs/Logger';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Reused for both branches so a failed probe never leaks error details.
function healthBody(database: 'up' | 'down') {
  return {
    status: database === 'up' ? 'ok' : 'degraded',
    database,
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET() {
  try {
    await db.execute(sql`select 1`);

    return NextResponse.json(healthBody('up'), noStore);
  } catch (error) {
    logger.error(`Health check failed: ${error instanceof Error ? error.message : String(error)}`);

    return NextResponse.json(healthBody('down'), {
      ...noStore,
      status: 503,
    });
  }
}
