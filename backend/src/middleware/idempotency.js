import IdempotencyKey from '../models/IdempotencyKey.js';

/**
 * Idempotency middleware for mutating POST endpoints.
 * If an `Idempotency-Key` header is supplied, replays the cached response on retries.
 */
export const idempotency = async (req, res, next) => {
  const rawKey = req.headers['idempotency-key'];
  if (!rawKey || !req.user?._id) {
    return next();
  }

  const key = String(rawKey).trim();
  const route = req.baseUrl + req.path;

  try {
    const existing = await IdempotencyKey.findOne({
      user: req.user._id,
      route,
      key,
    }).lean();

    if (existing) {
      return res.status(existing.statusCode).json(existing.responseBody);
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 500) {
        IdempotencyKey.create({
          user: req.user._id,
          route,
          key,
          statusCode: res.statusCode,
          responseBody: body,
        }).catch(() => {});
      }
      return originalJson(body);
    };

    next();
  } catch (err) {
    next(err);
  }
};
