/**
 * Browser allow-list for the built site. Tailwind is compiled and no inline script remains,
 * so scripts only come from Haven and the Google services it uses (Maps, Firebase sign-in).
 * Development keeps CSP off: Vite injects an inline preamble there.
 */
export const CONTENT_SECURITY_POLICY = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", 'https://maps.googleapis.com', 'https://apis.google.com', 'https://www.gstatic.com'],
  // React style attributes and the Google Maps widgets need inline styles.
  styleSrc: ["'self'", "'unsafe-inline'"],
  fontSrc: ["'self'", 'data:'],
  // Listing photos, avatars and map tiles come from several HTTPS hosts and uploads.
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  connectSrc: ["'self'", 'https://*.googleapis.com', 'https://*.firebaseio.com', 'wss://*.firebaseio.com', 'https://*.firebaseapp.com', 'https://geo.api.gouv.fr', 'https://data.geopf.fr', 'https://maps.googleapis.com'],
  // 'self', blob: and data: let the back office show Haven's own pages and documents in a pop-up (AdminViewer).
  frameSrc: ["'self'", 'blob:', 'data:', 'https://*.firebaseapp.com', 'https://apis.google.com', 'https://accounts.google.com'],
  workerSrc: ["'self'", 'blob:'],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'", 'https://checkout.stripe.com'],
  // Only Haven itself may show its pages in a frame (the back-office viewer); every other site stays refused.
  frameAncestors: ["'self'"],
};
