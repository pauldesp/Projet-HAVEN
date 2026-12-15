import express from 'express';
import type { ErrorRequestHandler } from 'express';

export function createApiRequestBodyParser() {
  const router = express.Router();
  // A 600 KiB optimized file needs about 800 KiB when encoded as base64.
  // This larger envelope applies only to endpoints accepting an optimized file.
  // Booking for a minor carries the parental authorization.
  router.use(['/api/users/me/identity-document', '/api/users/me/residence', '/api/stay-issues', /^\/api\/bookings$/, /^\/api\/booking-series$/, '/api/listings/test-create', /^\/api\/bookings\/[^/]+\/inventory$/, /^\/api\/bookings\/[^/]+\/damage-claim$/, '/api/admin/collective-damage'], express.json({ limit: '900kb' }));
  // Room identification photos are optimized and stored in separate private documents.
  router.use(/^\/api\/listings\/[^/]+\/access-instructions$/, express.json({ limit: '8mb' }));
  // Listing photos sent to Storage one at a time (about 45 KiB after optimization; up to 900 KiB accepted).
  router.use(['/api/listing-photos', '/api/users/me/avatar'], express.json({ limit: '1300kb' }));
  // Blog: an optimized image (up to 900 KiB) and long article texts.
  router.use('/api/admin/article-images', express.json({ limit: '1300kb' }));
  router.use(/^\/api\/admin\/articles(?:\/[^/]+)?$/, express.json({ limit: '400kb' }));
  // Support messages: up to three attachments of 700 KiB each, encoded.
  router.use([/^\/api\/support\/cases\/[^/]+\/reply$/, /^\/api\/admin\/support\/[^/]+\/reply$/], express.json({ limit: '3mb' }));
  router.use(express.json({ limit: '100kb' }));
  const handleSizeError: ErrorRequestHandler = (error, req, res, next) => {
    if (error?.type !== 'entity.too.large') return next(error);
    const isIdentityDocument = req.path === '/api/users/me/identity-document';
    return res.status(413).json({
      code: '413',
      error: isIdentityDocument
        ? 'Le document envoyé dépasse la taille autorisée. Choisissez une photo à optimiser ou un PDF de 600 Ko maximum.'
        : 'La requête dépasse la taille autorisée.'
    });
  };
  router.use(handleSizeError);
  return router;
}
