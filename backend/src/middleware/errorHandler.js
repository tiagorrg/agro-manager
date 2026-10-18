function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const mappings = {
    '22003': [400, 'INVALID_REQUEST', 'Число выходит за допустимые границы'],
    '23505': [409, 'CONFLICT', 'Запись уже существует'],
    '23503': [409, 'CONFLICT', 'Запись связана с другими данными'],
    '23514': [422, 'VALIDATION_ERROR', 'Нарушено ограничение данных'],
    '40001': [409, 'CONCURRENT_CHANGE', 'Данные изменились одновременно. Повторите действие'],
    '40P01': [409, 'CONCURRENT_CHANGE', 'Данные изменились одновременно. Повторите действие'],
  };
  const unavailable = /^(08|53|57P0)/.test(error.code || '') ||
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN'].includes(error.code) ||
    /connection (terminated|timeout)|timeout exceeded when trying to connect/i.test(error.message || '');
  let mapped = mappings[error.code];
  if (unavailable || req.path === '/health/db') mapped = [503, 'DATABASE_UNAVAILABLE', 'База данных недоступна'];
  if (!mapped && error.type === 'entity.parse.failed') mapped = [400, 'INVALID_REQUEST', 'Некорректный JSON'];
  if (!mapped && error.status >= 400 && error.status < 500) {
    mapped = [error.status, error.code || 'INVALID_REQUEST', error.message];
  }
  const [status, code, message] = mapped || [500, 'INTERNAL_SERVER_ERROR', 'Внутренняя ошибка сервера'];
  const payload = { code, message };
  if (status < 500 && error.details !== undefined) payload.details = error.details;
  return res.status(status).json({ ok: false, error: payload });
}

module.exports = { errorHandler };
