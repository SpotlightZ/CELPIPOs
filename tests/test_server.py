import hashlib
import http.client
import io
import json
import os
import pathlib
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
import zipfile
from unittest.mock import patch
import server


class Connection:
    def __init__(self, data):
        self.data = io.BytesIO(data)
        self.out = io.BytesIO()

    def makefile(self, *args):
        return self.data

    def sendall(self, data):
        self.out.write(data)


def call(method, path, payload=None, cookie='', status=200):
    binary = isinstance(payload, bytes)
    mime = 'application/octet-stream' if binary else 'application/json'
    body = payload if binary else server.encode(payload).encode() if payload is not None else b''
    headers = (f'{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:8791\r\n'
               f'Origin: http://127.0.0.1:8791\r\nContent-Type: {mime}\r\n'
               f'Content-Length: {len(body)}\r\nCookie: {cookie}\r\n\r\n')
    sock = Connection(headers.encode()+body)
    server.Handler(sock, ('127.0.0.1',12345), object())
    sock.out.seek(0)
    resp = http.client.HTTPResponse(Connection(sock.out.read()))
    resp.begin()
    data=resp.read()
    assert resp.status==status,(method,path,resp.status,data[:200])
    if resp.getheader('Content-Type').startswith('application/json'):
        data=json.loads(data)
    return data,resp.getheader('Set-Cookie','').split(';')[0]


def item(kind, id, tick=1000, **fields):
    return {'kind':kind,'data':{'id':id,'updated':tick,'created':tick,**fields}}


class ServerTest(unittest.TestCase):
    def setUp(self):
        sandbox=tempfile.TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.data=pathlib.Path(sandbox.name)
        change=patch.object(server,'DATA',self.data)
        change.start()
        self.addCleanup(change.stop)
        self.addCleanup(os.umask,os.umask(0o077))
        server.init()
        server.init()
        self.login={'email':'demo@example.test','password':'temporary-local-sample'}
        self.owner,self.first=call('POST','/api/register',self.login)
        self.uid=self.owner['id']

    def push(self,*changes,client='first',cookie=None,status=200):
        data={'client':client,'owner':self.uid,'changes':list(changes)}
        return call('POST','/api/sync/push',data,cookie or self.first,status)[0]

    def test_account_logout_separate_from_deletion(self):
        call('GET','/api/sync/pull',status=401)
        call('POST','/api/register',self.login,status=409)
        entry=item('scores','one',date='2026-12-16',type='official',unit='level',manual=True,values={'speaking':8,'reading':8,'writing':10,'listening':9})
        self.push(entry)
        call('POST','/api/logout',{},self.first)
        call('GET','/api/session',cookie=self.first,status=401)
        _,second=call('POST','/api/login',self.login)
        records,_=call('GET','/api/export',cookie=second)
        self.assertEqual(records['scores'],[entry['data']])
        call('DELETE','/api/account',{'password':'wrong'},second,403)
        server.backup()
        call('DELETE','/api/account',self.login,second)
        self.assertFalse(list((self.data/'backups').iterdir()))
        call('GET','/api/session',cookie=second,status=401)
        with server.db() as db:
            self.assertFalse(db.execute('SELECT * FROM records').fetchall())

    def test_immutable_evidence_and_conflicting_edits(self):
        meta=dict(attempt='essay',number=0,date='2026-12-15',type='email',source='self',prompt='Write a letter.',text='Dear friend')
        original=item('versions','v0',**meta)
        ack=self.push(original)
        self.assertEqual(self.push(original),ack)
        self.push(item('versions','other',**meta),status=409)
        self.push(item('versions','v0',**{**meta,'text':'New'}),status=409)
        for method in ['PUT','DELETE','PATCH']:
            call(method,'/api/writing/attempts/essay/versions/0',{},self.first,409)
        with server.db() as db:
            for sql in ['DELETE FROM records',"UPDATE records SET updated_at=1"]:
                with self.assertRaises(sqlite3.IntegrityError):db.execute(sql)
        meta['number']=1
        a=item('versions','v1a',**meta)
        b=item('versions','v1b',**meta)
        self.push(a)
        result=self.push(b,client='second')
        self.assertEqual(result['items'][0]['data']['number'],2)
        self.assertEqual(self.push(b,client='second'),result)
        self.assertEqual(len(call('GET','/api/versions',cookie=self.first)[0]),3)

    def test_sync_and_draft_recovery(self):
        _,second=call('POST','/api/login',self.login)
        first=item('drafts','d1',date='2026-12-16',limit=1620,started=300,type='email',source='ai',prompt='A prompt',text='Offline draft')
        cursor=self.push(first)['items'][0]['rev']
        later=item('drafts','d1',1100,date='2026-12-16',limit=1620,started=300,type='email',source='ai',prompt='A prompt',text='New draft')
        self.push(later,cookie=second,client='phone')
        pull=call('GET','/api/sync/pull?since='+str(cursor),cookie=self.first)[0]['items']
        self.assertEqual([x['kind'] for x in pull],['recovery','drafts'])
        self.assertEqual(pull[0]['data']['text'],'Offline draft')
        task=dict(title='Test',minutes=20,skill='reading',date='2026-12-16',original='2026-12-16')
        self.push(item('tasks','t',500,status='done',**task))
        answer=self.push(item('tasks','t',400,status='todo',**task),cookie=second,client='phone')
        self.assertEqual(answer['items'][0]['data']['status'],'done')
        call('POST','/api/sync/push',{'owner':'other','changes':[first]},self.first,403)

    def test_validation_and_atomic_batch(self):
        practice=item('scores','practice',date='2026-12-15',unit='percent',type='practice',values={'reading':85.5})
        for invalid in [item('scores','bad',date='2026-12-15',unit='level',type='mock',values={'reading':8}),
                        item('scores','bad',date='2026-12-15',unit='percent',type='official',values={'reading':80}),
                        item('resources','bad',name='Material',url='https://www.celpip.ca/',skills=['reading'],origin='官方',cost='免费',body='not permitted'),
                        item('scores','bad',unit='level',type='official',values={}),
                        item('feedback','bad',version='x',text='hello',dimension='用时',source='unknown')]:
            self.push(practice,invalid,status=422)
        self.assertEqual(call('GET','/api/scores',cookie=self.first)[0],[])
        self.push(practice)
        self.assertEqual(call('GET','/api/scores',cookie=self.first)[0][0]['unit'],'percent')

    def test_private_recording_and_backups(self):
        ffmpeg=shutil.which('ffmpeg')
        audio=(subprocess.check_output([ffmpeg,'-v','error','-f','lavfi','-i','sine=frequency=440:duration=9','-ar','16000','-ac','1','-f','wav','pipe:1']) if ffmpeg else b'a'*(server.CHUNK+10000))
        path='/api/audio/record/'
        info={'bytes':len(audio),'mime':'audio/wav'}
        plan,_=call('POST',path+'upload',info,self.first)
        self.assertGreater(len(plan['urls']),1)
        for i,url in enumerate(plan['urls']):
            part=audio[i*server.CHUNK:(i+1)*server.CHUNK]
            call('PUT',url,part,self.first)
        call('POST',path+'complete',{**info,'hash':hashlib.sha256(audio).hexdigest()},self.first)
        self.push(item('speaking','record',date='2026-12-16',type=1,seconds=9,source='self',prompt='Practice',**info))
        _,second=call('POST','/api/login',self.login)
        url=call('POST',path+'download',{},second)[0]['url']
        call('GET',url,status=401)
        self.assertEqual(call('GET',url,cookie=second)[0],audio)
        call('POST',path+'upload',{**info,'bytes':1},second,409)
        if ffmpeg:
            wav=call('POST',path+'playback',{},second)[0]['url']
            self.assertTrue(call('GET',wav,cookie=second)[0].startswith(b'RIFF'))
        server.backup(True)
        folder=self.data/'backups'
        with sqlite3.connect(next(folder.glob('*.sqlite'))) as backup:
            self.assertEqual(backup.execute('SELECT COUNT(*) FROM sessions').fetchone()[0],0)
        with zipfile.ZipFile(next(folder.glob('*.zip'))) as monthly:
            self.assertEqual(monthly.read('audio/'+self.uid+'/record'),audio)
            self.assertIn('records.json',monthly.namelist())
        from restore import restore
        target=self.data/'restored'
        archive=next(folder.glob('*.zip'))
        self.assertEqual(restore(archive,target),1)
        self.assertEqual((target/'audio'/self.uid/'record').read_bytes(),audio)
        with self.assertRaises(FileExistsError): restore(archive,target)
        with patch.object(server,'DATA',target):
            server.init()
            _,restored_cookie=call('POST','/api/login',self.login)
            data,_=call('GET','/api/export',cookie=restored_cookie)
            self.assertEqual(data['speaking'][0]['bytes'],len(audio))

    def test_shell_manifest_and_cache(self):
        import re
        sw=call('GET','/sw.js')[0].decode()
        shell=call('GET','/')[0].decode()
        for filename in re.findall(r'<script src="([^"]+)"',shell):
            self.assertIn(filename,sw)
        for filename in re.findall(r"'([^']+\.(?:js|css|html|webmanifest|png|svg))'",sw):
            self.assertTrue(call('GET','/'+filename)[0])
        call('GET','/.prepos/prepos.sqlite',status=404)
        self.assertEqual(json.loads(call('GET','/manifest.webmanifest')[0])['display'],'standalone')


    def test_resource_apis(self):
        def req(method,path,body=None,status=200):
            return call(method,'/api/'+path,body,self.first,status)[0]
        goal={'speaking':8,'reading':8,'writing':10,'listening':9}
        self.push(item('profile','profile',name='Test',exam='2027-03-15',start='2026-12-14',
                       stage='proficient',timezone='UTC',intervals=[1,3,7,14,30],minutes=630,
                       baseWeight=10,writing={'email':27,'survey':26},speaking=[['t','t',30,60]]*8))
        req('PUT','targets',{'proficient':goal,'superior':goal,'effective':'2025-01-01',
                              'source':'Reference','checked':'2025-01-01'})
        self.assertIsNone(req('GET','home')['dashboard']['focus'])
        req('POST','scores',dict(date='2025-04-04',unit='level',type='official',
                                 values={**goal,'writing':8},manual=True))
        self.assertEqual(req('GET','dashboard/gap')['focus'],'writing')
        task=req('POST','tasks',dict(title='Study',date='2026-12-15',skill='reading',minutes=45))
        changed=req('PATCH','tasks/'+task['data']['id'],dict(status='rescheduled',date='2026-12-17'))
        self.assertEqual(changed['data']['original'],'2026-12-15')
        self.assertEqual(changed['data']['status'],'todo')
        sample=req('POST','writing/attempts',dict(type='email',source='self',prompt='Request time off'))
        path='writing/attempts/'+sample['data']['id']+'/'
        req('PUT',path+'draft',{'text':'Dear Pat'})
        req('POST',path+'submit',{})
        req('POST',path+'versions',{'text':'Dear Patricia'})
        req('PUT',path+'draft',{'text':'new'},409)
        req('POST',path+'submit',{},409)
        self.assertEqual(len(req('GET',path+'versions')),2)
        self.assertEqual(req('GET',path+'diff?from=0&to=1')[-1]['after'],'Patricia')
        d=server.datetime.datetime.now(server.datetime.timezone.utc).date().isoformat()
        m=req('POST','mistakes',dict(date=d,skill='listening',source='Set A',answer='B',
                                     correct='D',question='Question 4',reason='观点判断错误'))
        self.assertEqual(req('GET','mistakes/summary?days=14&skill=listening'),{'观点判断错误':1})
        r=req('POST','mistakes/'+m['data']['id']+'/review',{'correct':True})
        self.assertEqual(r['data']['stage'],1)
        link=req('POST','resources',dict(name='Calendar',url='https://www.celpip.ca/',
                                         skills=['writing'],origin='官方',cost='免费'))
        req('POST','resources/'+link['data']['id']+'/uses',{'date':d})
        self.assertEqual(req('GET','uses')[0]['resource'],link['data']['id'])

