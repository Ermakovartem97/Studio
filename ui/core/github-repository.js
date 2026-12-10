export function githubRepository(value) {
  if (typeof value!=='string') return '';
  const path=value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  const parts=/^([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,100})$/i.exec(path);
  return parts && !['.','..'].includes(parts[2]) ? parts[0] : '';
}
