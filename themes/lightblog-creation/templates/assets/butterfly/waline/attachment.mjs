const imageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

export async function uploadCommentImage(file, endpoint, signedIn) {
  if (!endpoint) {
    throw new Error(signedIn ? '当前账号没有上传权限，可以粘贴已公开的图片链接。' : '请登录后上传，或粘贴已公开的图片链接。');
  }
  if (!imageTypes.has(file.type)) throw new Error('请选择 PNG、JPEG、GIF、WebP 或 AVIF 图片。');
  if (file.size > 128000) throw new Error('图片大小不能超过 128 KB。');

  const body = new FormData();
  body.append('file', file);
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'same-origin', headers: {Accept: 'application/json'}, body,
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.detail || '图片上传失败，请稍后重试。');
  }
  const {status} = await response.json();
  if (!status?.permalink) throw new Error('图片地址暂时不可用，请稍后在附件中查看。');
  const url = new URL(status.permalink, document.baseURI);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('图片地址无效，请在附件中查看。');
  }
  return url.href.replace(/[()]/g, char => char === '(' ? '%28' : '%29');
}
