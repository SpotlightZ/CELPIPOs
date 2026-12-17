"""Create a fresh Windows starter package with an explicit allowlist, no personal data."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import re
import subprocess
import tempfile

root = Path(__file__).resolve().parent.parent
subprocess.run(['node', 'tools/catalog.mjs'], cwd=root, check=True)
files = ['index.html', 'app.js', 'sw.js', 'manifest.webmanifest', 'styles.css',
         'icon.svg', 'server.py', 'routes.py', 'restore.py', 'Start-PrepOS.cmd', '练习与资料清单.md',
         'assets/LUCIDE-LICENSE.txt', 'migrations/001_core.sql','PrepOS-题库模板.csv']
files += re.findall(r"'((?:src|assets)/[\w.-]+)'", (root/'sw.js').read_text(encoding='utf-8'))
archive = root/'PrepOS-Windows.zip'
with ZipFile(archive, 'w', ZIP_DEFLATED) as out:
    for name in files:
        out.write(root/name, 'PrepOS/'+name)
    out.writestr('PrepOS/先读我.txt', '''PrepOS · Windows 本机版

请先解压整个文件夹，再双击 Start-PrepOS.cmd。启动后保持命令窗口打开，按 Ctrl+C 停止。
有 Python 3.10 或更高版本时，服务默认运行在 http://127.0.0.1:8791/ 。
如果浏览器没有自动打开，请用 Edge 访问这个地址。

没有 Python 也可以在 Edge 中打开 index.html 使用本机练习模式。它与本机服务版的数据分别保存。
Windows 首次打开时可进入「设置与备份」修改称呼、考试日期和学习计划。

这是一份全新副本，不包含其他人的学习资料。它不能自动连接另一台电脑。
两人分别用各自的本地副本练习时，请各自备份。若后续使用同一网络服务，请先确认账号已隔离。

初始练习、资料与添加方式详见「练习与资料清单.md」。
'''.replace('\n','\r\n').encode('utf-8-sig'))
with ZipFile(archive) as bundle, tempfile.TemporaryDirectory() as folder:
    assert bundle.testzip() is None
    assert all('.prepos/' not in n and '.sqlite' not in n for n in bundle.namelist())
    bundle.extractall(folder)
    base = Path(folder)/'PrepOS'
    for asset in re.findall(r"'([\w./-]+\.(?:js|svg|png|html|css|webmanifest))'",(base/'sw.js').read_text(encoding='utf-8')):
        assert (base/asset).is_file(), asset
    subprocess.run(['python3','server.py','--backup'],cwd=base,check=True)
    subprocess.run(['node','--check','app.js'],cwd=base,check=True)
    print('Archive verified:', len(bundle.namelist()),'files,',archive.stat().st_size,'bytes')
