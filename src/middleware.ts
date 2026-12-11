import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const SESSION_COOKIE = 'spreadcraft_session'
const PROTECTED = [/^\/(dashboard|portfolio|watchlist|alerts|activity|notifications|inbox|propose|console|settings|help|onboarding)(\/|$)/, /^\/w(\/|$)/]

/** Request id and pathname for server components, plus a cheap "is there a session cookie at all" gate for protected paths. */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl
  if (PROTECTED.some((r) => r.test(pathname)) && !req.cookies.get(SESSION_COOKIE)) {
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    url.search = `?next=${encodeURIComponent(pathname + search)}`
    return NextResponse.redirect(url)
  }
  const headers = new Headers(req.headers)
  const rid = headers.get('x-request-id') ?? `req_${crypto.randomUUID().slice(0, 12)}`
  headers.set('x-request-id', rid)
  headers.set('x-pathname', pathname + search)
  const res = NextResponse.next({ request: { headers } })
  res.headers.set('x-request-id', rid)
  return res
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'] }
