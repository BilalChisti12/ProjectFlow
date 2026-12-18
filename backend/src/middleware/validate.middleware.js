/**
 * Validates req.params, req.query, and req.body against Zod schemas.
 * Replaces properties with parsed output so unknown fields are stripped.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body ?? {});
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
