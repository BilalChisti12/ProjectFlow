export class AppError extends Error {
  /**
   * Operational HTTP error handled cleanly by the global error middleware.
   * @param {string} message Human-readable error message
   * @param {number} [statusCode=500] HTTP status code
   * @param {string} [code='INTERNAL_ERROR'] Machine-readable error code
   * @param {unknown} [details=null] Optional structured validation/field details
   */
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
