/* Chilgok fire station - TEST scope only: /7GOK-FIRE/test/ */
'use strict';
self.addEventListener('push',event=>{
 let payload={};
 try{payload=event.data?.json()||{}}catch(_){payload={body:'연결송수구 오류신고가 접수되었습니다.'}}
 const title='[칠곡소방서] '+(typeof payload.title==='string'?payload.title:'연결송수구 오류신고');
 const body=typeof payload.body==='string'?payload.body:'새로운 오류신고가 접수되었습니다.';
 const url=new URL('./',self.registration.scope).href;
 event.waitUntil(self.registration.showNotification(title,{
  body,tag:payload.tag||'cg-standpipe-issue',renotify:true,
  data:{url}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const url=new URL('./',self.registration.scope).href;
 event.waitUntil((async()=>{
  const wins=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const win of wins){if(win.url.startsWith(url)){await win.focus();return}}
  await self.clients.openWindow(url);
 })());
});
