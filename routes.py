"""Resource API for tools that use the same records as the offline first client."""
from collections import Counter
import datetime as dt
import difflib
import json
import re
import time
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def resource_api(c, user, method, path, query, body, *, save, audio, require, date, errors):
    now = int(time.time() * 1000)
    subjects = ('listening','reading','writing','speaking')
    create = method == 'POST'
    read = method == 'GET'
    def rows(kind):
        return [json.loads(row[0]) for row in c.execute(
            'SELECT data FROM records WHERE kind=? AND user_id=? AND deleted_at IS NULL ORDER BY rev',
            (kind,user))]
    def one(kind, key):
        found = c.execute(
            'SELECT data FROM records WHERE kind=? AND id=? AND user_id=? AND deleted_at IS NULL',
            (kind,key,user)).fetchone()
        require(found, '记录不存在',404)
        return json.loads(found[0])
    def write(kind, attrs, existing=None):
        data = {**(existing or {}),**attrs}
        data['id'] = existing['id'] if existing else attrs.get('id',uuid.uuid4().hex)
        data['created'] = existing['created'] if existing else attrs.get('created',now)
        data['updated'] = max(now,existing['updated']+1) if existing else attrs.get('updated',now)
        rev, record = save(c,user,'manual',kind,data)
        return {'rev':rev,'data':record}
    def active_dates(kind):
        start,end=query.get('from','0001-01-01'),query.get('to','9999-12-31')
        t=query.get('task_type') or query.get('type')
        return [r for r in rows(kind) if start<=r['date']<=end and
                (not t or str(r.get('type',''))==t) and
                (not query.get('skill') or r.get('skill')==query['skill'])]
    def config():
        profile=rows('profile')
        require(profile,'请先同步练习配置',409)
        return profile[-1]
    def localday():
        try: return dt.datetime.now(ZoneInfo(config()['timezone'])).date()
        except ZoneInfoNotFoundError: raise errors(422,'请检查时区设置')
    def target_gap(day):
        stage=query.get('stage',config()['stage'])
        require(stage in ('proficient','superior'))
        targets=[r for r in rows('targets') if r['effective']<=day.isoformat()]
        require(targets,'尚无生效的目标配置',409)
        goals=max(targets,key=lambda t:(t['effective'],t['created']))[stage]
        scores=[r for r in rows('scores') if r['date']<=day.isoformat() and r['type']=='official']
        latest=max(scores,key=lambda r:(r['date'],r['created']),default=None)
        gaps={s:max(0,goals[s]-latest['values'][s]) if latest else None for s in subjects}
        start=(day-dt.timedelta(days=13)).isoformat()
        minutes=Counter()
        for t in rows('tasks'):
            completed=t.get('completed') or t['date']
            if t['status']=='done' and start<=completed<=day.isoformat():
                minutes[t['skill']]+=t['minutes']
        met=latest is not None and not any(gaps.values())
        focus=min(subjects,key=lambda s:(-gaps[s],minutes[s])) if latest and not met else None
        return {'stage':stage,'targets':goals,'official':latest,'gap':gaps,'met':met,'focus':focus}
    if read and path in ('/api/home','/api/dashboard/gap'):
        day=localday()
        result=target_gap(day)
        if path.endswith('/gap'):return result
        monday=day-dt.timedelta(days=day.weekday())
        week=[t for t in rows('tasks') if monday.isoformat()<=t['date']<(monday+dt.timedelta(days=7)).isoformat()]
        done=[t for t in week if t['status']=='done']
        return {'tasks':[t for t in week if t['date']==day.isoformat()],
                'week':{'done':len(done),'total':len(week),'minutes':sum(t['minutes'] for t in done)},
                'exam':config()['exam'],'dashboard':result}
    if read and path=='/api/mistakes/summary':
        days=int(query.get('days',14))
        require(days in (7,14,30))
        end=localday()
        start=(end-dt.timedelta(days=days-1)).isoformat()
        return dict(Counter(m['reason'] for m in active_dates('mistakes') if start<=m['date']<=end.isoformat()))
    match=re.fullmatch(r'/api/mistakes/([\w-]+)/review',path)
    if match and create:
        prev=one('mistakes',match[1])
        require(isinstance(body.get('correct'),bool))
        require(not prev.get('mastered'),'已经掌握',409)
        day=localday()
        stage=prev['stage']+1 if body['correct'] else 0
        intervals=config()['intervals']
        done=stage>=len(intervals)
        nxt=None if done else (day+dt.timedelta(days=intervals[stage])).isoformat()
        history=prev.get('history',[])+[{'date':day.isoformat(),'correct':body['correct']}]
        return write('mistakes',{'stage':stage,'reviewed':day.isoformat(),'history':history,
                                  'mastered':done,'next':nxt},prev)
    if create and path=='/api/mistakes':
        require(date(body.get('date')))
        data={'stage':0,'mastered':False,**body}
        if not data.get('next'):
            first=dt.date.fromisoformat(data['date'])+dt.timedelta(days=config()['intervals'][0])
            data['next']=first.isoformat()
        return write('mistakes',data)
    match=re.fullmatch(r'/api/tasks/([\w-]+)',path)
    if match and method=='PATCH':
        prev=one('tasks',match[1])
        attrs={k:v for k,v in body.items() if k in ('title','date','minutes','status','skill','type')}
        if attrs.get('status')=='rescheduled':
            require(date(attrs.get('date')) and attrs['date']!=prev['date'])
            attrs['status']='todo'
        if 'status' in attrs:
            attrs['completed']=localday().isoformat() if attrs['status']=='done' else None
        return write('tasks',{**attrs,'edited':True},prev)
    if create and path=='/api/tasks':
        return write('tasks',{'original':body.get('date'),'status':'todo','order':9,**body})
    if path=='/api/targets' and method=='PUT':
        return write('targets',{**body,'id':uuid.uuid4().hex})
    match=re.fullmatch(r'/api/resources/([\w-]+)/uses',path)
    if create and match:
        one('resources',match[1])
        return write('uses',{**body,'resource':match[1]})
    if path=='/api/speaking/attempts':
        if read:return active_dates('speaking')
        if create:
            key=body.get('id',uuid.uuid4().hex)
            return {'id':key,**audio(c,user,key,'upload',body)}
    match=re.fullmatch(r'/api/speaking/attempts/([\w-]+)/complete',path)
    if create and match:
        audio(c,user,match[1],'complete',body)
        return write('speaking',{k:v for k,v in {**body,'id':match[1]}.items() if k!='hash'})
    if path=='/api/writing/attempts':
        if read:
            return [r for r in active_dates('versions') if r['number']==0]
        if create:
            require(body.get('type') in ('email','survey'))
            require(not any(x['attempt']==body.get('id') for x in rows('versions')),'原稿已提交',409)
            return write('drafts',{'text':'','started':now,'date':localday().isoformat(),
                                   'limit':config()['writing'][body['type']]*60,**body})
    match=re.fullmatch(r'/api/writing/attempts/([\w-]+)/(draft|submit|versions|diff)',path)
    if match:
        attempt,action=match.groups()
        versions=sorted((r for r in rows('versions') if r['attempt']==attempt),key=lambda r:r['number'])
        if action=='draft' and method=='PUT':
            require(not versions,'原稿不可修改',409)
            return write('drafts',{'text':body['text']},one('drafts',attempt))
        if action=='submit' and create:
            require(not versions,'原稿不可重复提交',409)
            draft=one('drafts',attempt)
            used=max(0,(now-draft['started'])//1000)
            original={**draft,'id':uuid.uuid4().hex,'created':now,'updated':now,'date':localday().isoformat(),
                      'used':used,'overtime':used>draft['limit'],'number':0,'attempt':attempt,
                      'text':body.get('text',draft['text'])}
            result=write('versions',original)
            write('drafts',{'deleted':True,'text':''},draft)
            return result
        if action=='versions' and read:return versions
        require(versions,'无已提交的原稿',409)
        if action=='versions' and create:
            attrs={'id':uuid.uuid4().hex,'text':body['text'],'number':versions[-1]['number']+1,'created':now,'updated':now}
            return write('versions',{**versions[0],**attrs})
        if action=='diff' and read:
            by_number={r['number']:r['text'] for r in versions}
            def words(key,default):
                return re.findall(r"\s+|[\w’'-]+|[^\s]",by_number[int(query.get(key,default))])
            left,right=words('from',0),words('to',versions[-1]['number'])
            edits=difflib.SequenceMatcher(None,left,right,autojunk=False)
            return [{'operation':op,'before':''.join(left[i:j]),'after':''.join(right[k:l])}
                    for op,i,j,k,l in edits.get_opcodes()]
    if path in ('/api/tasks','/api/mistakes','/api/scores') and read:return active_dates(path[5:])
    if path in ('/api/targets','/api/scores','/api/resources','/api/feedback') and create:
        return write(path[5:],body)
    return None
