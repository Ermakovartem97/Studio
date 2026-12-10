export const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://avatars.githubusercontent.com; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
};

export function json(data, status = 200) {
  return Response.json(data, { status, headers });
}
