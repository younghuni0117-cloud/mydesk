"""Copy only public browser runtime files into an isolated phone-test web root."""
import argparse
import ast
import json
from pathlib import Path
import re
import shutil

ROOT=Path(__file__).resolve().parents[2]

def prepare(destination):
    destination=destination.resolve()
    # Never serve the repository root, local runs, credentials or developer fixtures.
    destination.relative_to(ROOT/'.microduck-validation')
    if destination==ROOT/'.microduck-validation':
        raise ValueError('Use a dedicated preview subdirectory')
    paths=ast.literal_eval(re.search(r'const paths=(\[.*?\]);', (ROOT/'microduck-browser-sw.js').read_text()).group(1))
    public={p.split('?')[0] for p in paths}
    public.add('microduck-browser-sw.js')
    manifest=json.loads((ROOT/'assets/microduck-browser/manifest.json').read_text())
    public.update('assets/microduck-browser/'+x['url'] for x in manifest['files'].values())
    public.update(['assets/microduck-browser/README.md','assets/microduck-browser/Apache-2.0.txt'])
    public.update(str(p.relative_to(ROOT)) for p in (ROOT/'docs/microduck').rglob('*.md'))
    public.update(str(p.relative_to(ROOT)) for p in (ROOT/'docs/microduck/third-party').glob('*LICENSE.txt'))
    for relative in sorted(public):
        if any(part.startswith('.') for part in Path(relative).parts):
            raise ValueError('Hidden/traversal path in preview assets')
        source=(ROOT/relative).resolve()
        source.relative_to(ROOT)
        target=destination/relative
        target.resolve().relative_to(destination)
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,target)
    page=destination/'microduck-browser.html'
    html=page.read_text().replace('<p id="offline"', '<div class="duck-notice"><strong>폴드8 시험용 페이지</strong><span>기존 홈페이지와 저장 위치가 다릅니다. 처음에는 2 update로 시험하세요. 학습 결과는 백업 파일로 보관할 수 있습니다.</span></div>\n<p id="offline"').replace('max="1000" value="10"','max="1000" value="2"')
    page.write_text(html)
    (destination/'_preview-files.json').write_text(json.dumps(sorted(public)))
    print(json.dumps({'directory':str(destination),'files':len(public),'bytes':sum((destination/p).stat().st_size for p in public)},indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory',type=Path,default=ROOT/'.microduck-validation/phone-preview')
    prepare(parser.parse_args().directory)
