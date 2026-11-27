"""Каналы уведомлений. Сетевые вызовы выполняются без SQL транзакции."""
from typing import Protocol
from urllib.parse import urlsplit,unquote
from email.message import EmailMessage
import hashlib,hmac
import httpx,orjson,aiosmtplib

class NotificationChannel(Protocol):
    async def send(self,payload:dict)->None: ...

class Webhook:
    def __init__(self,url:str,secret:str=''): self.url=url; self.secret=secret
    async def send(self,payload:dict)->None:
        data=orjson.dumps(payload); signature=hmac.new(self.secret.encode(),data,hashlib.sha256).hexdigest()
        async with httpx.AsyncClient(timeout=10,follow_redirects=False) as client:
            response=await client.post(self.url,content=data,headers={'Content-Type':'application/json','X-Errata-Signature':'sha256='+signature}); response.raise_for_status()
class Slack(Webhook):
    async def send(self,payload:dict)->None: await super().send({'text':format_alert(payload)})
class Telegram(Webhook):
    def __init__(self,token:str,chat_id:str): super().__init__(f'https://api.telegram.org/bot{token}/sendMessage'); self.chat_id=chat_id
    async def send(self,payload:dict)->None: await super().send({'chat_id':self.chat_id,'text':format_alert(payload)})
class Email:
    def __init__(self,url:str,to:str,sender:str): self.url=url; self.to=to; self.sender=sender
    async def send(self,payload:dict)->None:
        p=urlsplit(self.url); message=EmailMessage(); message['From']=self.sender; message['To']=self.to; message['Subject']='Errata: '+str(payload.get('kind','alert')); message.set_content(format_alert(payload))
        await aiosmtplib.send(message,hostname=p.hostname,port=p.port or (465 if p.scheme=='smtps' else 587),username=unquote(p.username) if p.username else None,password=unquote(p.password) if p.password else None,use_tls=p.scheme=='smtps',timeout=15)
def format_alert(payload:dict)->str: return f"{payload.get('kind')}: {payload.get('title','')} (project {payload.get('project_id')}, issue {payload.get('issue_id')})"
def channel(settings,action)->NotificationChannel:
    kind=action['type']
    if kind=='webhook': return Webhook(action['url'],action.get('secret',''))
    if kind=='slack': return Slack(action['url'])
    if kind=='telegram': return Telegram(action['token'],action['chat_id'])
    if kind=='email': return Email(settings.EMAIL_URL,action['to'],action.get('from','errata@localhost'))
    raise ValueError('unknown notification channel')
