"""Build a GitHub Pages site from the offline asset manifest, never from personal data."""
from pathlib import Path
from hashlib import sha256
import re
import tempfile

root = Path(__file__).resolve().parents[1]
assets = {'assets/LUCIDE-LICENSE.txt', 'sw.js'}
worker = (root / 'sw.js').read_text(encoding='utf-8')
for filename in re.findall(r"'([^']+)'", worker.split('const files = [')[1].split('];')[0]):
    if not re.fullmatch(r'index\.html|app\.js|styles\.css|icon\.svg|manifest\.webmanifest|src/[\w-]+\.js|assets/[\w-]+\.(?:svg|png)',filename):
        raise ValueError('Unexpected asset '+filename)
    assets.add(filename)

def build(target):
    target.mkdir(parents=True, exist_ok=True)
    digest = sha256()
    for filename in sorted(assets - {'sw.js'}):
        source = root/filename
        if source.is_symlink() or not source.resolve().is_relative_to(root):
            raise ValueError('Expected a local site file')
        dest = target/filename
        dest.parent.mkdir(exist_ok=True, parents=True)
        content = source.read_bytes()
        if filename=='index.html':
            content = content.replace(b'<head>', b'<head>\n    <meta name="prepos-static" content="github-pages" />')
        digest.update(content)
        dest.write_bytes(content)
    rev=digest.hexdigest()[:12]
    result = re.sub(r"const cacheName\s*=\s*cachePrefix\s*\+\s*'[^']+';", f"const cacheName = cachePrefix + '{rev}';",worker)
    if rev not in result: raise ValueError('Cannot set cache version')
    (target/'sw.js').write_text(result,encoding='utf-8')
    (target/'.nojekyll').touch()
    print(f'Built {len(assets)} static files, cache version {rev}')

if __name__=='__main__':
    build(root/'docs')

