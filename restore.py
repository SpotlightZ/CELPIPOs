#!/usr/bin/env python3
"""Verify a PrepOS monthly archive and restore it to a new directory."""
import argparse
import contextlib
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile
import zipfile


def restore(archive, destination):
    destination = Path(destination).resolve()
    if destination.exists():
        raise FileExistsError('请指定一个不存在的新目录，不会覆盖现有数据。')
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp, zipfile.ZipFile(archive) as bundle:
        temp = Path(temp)
        for entry in bundle.infolist():
            parts = entry.filename.split('/')
            database = entry.filename == 'prepos.sqlite'
            if not database and (len(parts) != 3 or parts[0] != 'audio'):
                continue
            if any(not name or name in ('.','..') or '\\' in name for name in parts):
                raise ValueError('备份内的文件名无效')
            target = temp.joinpath(*parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            with bundle.open(entry) as src, target.open('xb') as out:
                shutil.copyfileobj(src, out)
            os.chmod(target, 0o600)
        db_path = temp/'prepos.sqlite'
        if not db_path.is_file():
            raise ValueError('缺少数据库文件')
        with contextlib.closing(sqlite3.connect(db_path)) as db:
            if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise ValueError('数据库校验失败')
            if db.execute('PRAGMA foreign_key_check').fetchone():
                raise ValueError('数据关联校验失败')
            db.execute('DELETE FROM sessions')
            db.commit()
            objects = list(db.execute('SELECT user_id,id,bytes FROM objects'))
            for user, key, size in objects:
                if any(not part or part in ('.','..') or '/' in part or '\\' in part for part in (user,key)):
                    raise ValueError('录音名称无效')
                if (temp/'audio'/user/key).stat().st_size != size:
                    raise ValueError('录音字节数校验失败')
        temp.rename(destination)
        return len(objects)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    print('已还原数据库，核对录音数量为', restore(args.archive, args.destination))

