const multer = require('multer');

function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.originalUrl}` });
}

function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
  }

  if (err.message && err.message.includes('Only .jpg')) {
    return res.status(400).json({ success: false, message: err.message });
  }

  if (err.code === 'ER_DUP_ENTRY') {
    return res
      .status(409)
      .json({ success: false, message: 'A record with these details already exists' });
  }

  if (
    err.code === 'ER_NO_REFERENCED_ROW' ||
    err.code === 'ER_NO_REFERENCED_ROW_2' ||
    err.code === 'ER_ROW_IS_REFERENCED_2'
  ) {
    return res.status(400).json({ success: false, message: 'Referenced record does not exist' });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Invalid request data' });
  }

  console.error(err);
  const statusCode =
    err.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
  // 4xx errors carry a message written for the user. For 5xx (unexpected crashes)
  // the real error is only logged on the server, never shown to the visitor.
  res.status(statusCode).json({
    success: false,
    message:
      statusCode < 500
        ? err.message || 'Request could not be completed'
        : 'Something went wrong on our side. Please try again in a moment.',
  });
}

module.exports = { notFound, errorHandler };
