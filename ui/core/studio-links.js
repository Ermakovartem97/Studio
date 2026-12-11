export function studioLinkHash(hash) {
  const match=/^#(invite|device)\/([A-Za-z0-9_-]{43})$/.exec(hash);
  return match ? {type:match[1],token:match[2]} : null;
}
