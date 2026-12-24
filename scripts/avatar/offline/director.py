"""Read-only Director contract check. No API clients, credentials or durable session store."""
import asyncio, json, os, subprocess, types
from pathlib import Path
from unittest.mock import AsyncMock
source = Path(__file__).resolve().parents[6] / 'backend/director'
def git(*args):return subprocess.check_output(['git','-C',str(source),*args],text=True).strip()
rev=git('rev-parse','origin/uat')
mod=types.ModuleType('companion_session')
exec(compile(git('show',rev+':src/utils/companion_session.py'),'companion_session.py','exec'),mod.__dict__)
ids='bob sage ember rook penny vera juno felix tao ollie clover ziggy maya arjun gabe kofi hana noor lucia dottie'.split()
async def check():
    os.environ['DIRECTOR_COMPANION_ENABLED']='true'
    handler=types.SimpleNamespace(session_manager=types.SimpleNamespace(set_context=AsyncMock(return_value=True)))
    for i,id in enumerate(ids):
        sender=types.SimpleNamespace(context={},id='fixture-'+str(i),user_id='fixture')
        identity=dict(id=id,name=id.title())
        assert mod.parse(id,id.title())==identity
        assert await mod.capture(handler,sender,id,id.title())==identity
        assert await mod.capture(handler,sender,'felix' if id!='felix' else 'bob','Changed')==identity
        wire={'type':'sync_response','payload':{}}
        mod.attach_sync(handler,sender,wire)
        assert wire['payload'].get('companion')==identity
        assert mod.greeting_text(identity).startswith("Hi, I'm "+id.title()+".")
    assert handler.session_manager.set_context.await_count==20
    assert not mod.parse('maya',None) and not mod.parse('**','Bob')
    os.environ['DIRECTOR_COMPANION_ENABLED']='false'
    wire={'type':'sync_response','payload':{}}
    mod.attach_sync(handler,sender,wire)
    assert wire['payload']=={} and await mod.capture(handler,sender,'bob','Bob') is None
    print(json.dumps({'status':'PASS','ids':len(ids),'revision':rev,'source':'companion_session.py','identityWrites':20,'live':False}))
asyncio.run(check())
