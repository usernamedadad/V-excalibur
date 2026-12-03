import { NextResponse, type NextRequest } from 'next/server';
import { publicApiGuard } from './lib/server/publicApiGuard';

export async function middleware(request: NextRequest) {
  return await publicApiGuard(request) ?? NextResponse.next();
}

export const config = { matcher: '/api/:path*' };
