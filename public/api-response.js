/* Every v2 JSON endpoint returns an object confirming the operation. */
async function readApiResponse(response) {
  const type = (response.headers.get('content-type') || '').split(';')[0].trim();
  let body;
  if (type === 'application/json' && !response.redirected) {
    try { body = await response.json(); } catch { /* Incomplete server response. */ }
  }
  if (response.ok && body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length) {
    return body;
  }
  let message = 'The server did not confirm this request. Check your connection and account access.';
  if (Array.isArray(body?.detail)) {
    message = body.detail.map(issue => {
      const field = (issue.loc || []).filter(part => part !== 'body').join(' / ');
      return [field, issue.msg].filter(Boolean).join(' — ');
    }).join('. ');
  } else if (typeof body?.detail === 'string') {
    message = body.detail;
  }
  const error = new Error(message);
  error.status = response.status;
  throw error;
}
