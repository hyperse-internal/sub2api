/**
 * Catch-all so probes like `/tools/.env` become a controlled 404 Response
 * instead of an unhandled "No route matches URL" Error in server logs.
 */
export function loader() {
  throw new Response('Not Found', { status: 404 });
}
